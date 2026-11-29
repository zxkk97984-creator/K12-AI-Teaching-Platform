import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AutomaticMemory } from "./AutomaticMemory";
import type { MemoryOverview } from "./memory-api";
let data: MemoryOverview;
let writes: { path: string; body: Record<string, unknown> }[];
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  writes = [];
  data = {
    total: 1,
    offset: 0,
    has_more: false,
    settings: { auto_enabled: true, use_enabled: true, revision: 1 },
    content_revision: 1,
    last_updated_at: null,
    summary_markdown: "- 喜欢天文",
    notice: "仅供个性化参考",
    tasks: [],
    items: [
      {
        id: "memory-1",
        key: "interest:astronomy",
        category: "INTEREST",
        statement: "喜欢天文",
        status: "ACTIVE",
        manual: false,
        revision: 1,
        valid_until: null,
        updated_at: "2026-09-29T00:00:00Z",
        sources: [],
        credibility: "STATED",
        statement_basis: "EXPLICIT",
        provenance: "VERIFIED",
      },
    ],
  };
  document.cookie = "sl_csrf=memory-test";
  vi.stubGlobal("confirm", () => true);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      const path = String(input);
      if (init?.method && init.method !== "GET") {
        const body = JSON.parse(String(init.body));
        writes.push({ path, body });
        if (path.endsWith("/settings"))
          data.settings = {
            ...data.settings,
            use_enabled: body.use_enabled,
            revision: 2,
          };
        if (body.action === "EDIT")
          data.items[0] = {
            ...data.items[0],
            statement: body.statement,
            manual: true,
            revision: 2,
            credibility: "CONFIRMED",
            statement_basis: "UNKNOWN",
          };
        if (body.action === "FORGET")
          data.items[0] = { ...data.items[0], status: "REMOVED", revision: 3 };
      }
      return new Response(JSON.stringify(data), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("separates lifecycle, credibility and provenance for an inferred item", async () => {
  data.items[0] = {
    ...data.items[0],
    status: "CANDIDATE",
    credibility: "INFERRED",
    statement_basis: "INFERRED",
    provenance: "SOURCE_DELETED",
  };
  render(<AutomaticMemory />);
  expect(await screen.findByText("系统推断")).toBeTruthy();
  expect(screen.getByText("待确认")).toBeTruthy();
  expect(screen.getByText(/待确认的内容不会用于辅导/)).toBeTruthy();
  expect(screen.getByText(/系统根据对话推测/)).toBeTruthy();
  expect(screen.getByText(/来源会话已删除/)).toBeTruthy();
});
it("keeps the source explanation on a forgotten item", async () => {
  data.items[0] = {
    ...data.items[0],
    status: "REMOVED",
    credibility: "UNKNOWN",
    statement_basis: "UNKNOWN",
    provenance: "UNKNOWN",
  };
  render(<AutomaticMemory />);
  fireEvent.click(await screen.findByLabelText("显示已遗忘的条目"));
  expect(await screen.findByText("已遗忘")).toBeTruthy();
  expect(screen.getByText("来源未确认")).toBeTruthy();
  expect(screen.getByText(/原始来源无法复核/)).toBeTruthy();
});
it("edits and forgets an automatic item while keeping a visible control", async () => {
  render(<AutomaticMemory />);
  fireEvent.click(
    await screen.findByRole("button", { name: "更正" }),
  );
  fireEvent.change(screen.getByLabelText("更正记忆"), {
    target: { value: "现在更喜欢生物" },
  });
  fireEvent.click(screen.getByRole("button", { name: "保存更正" }));
  await waitFor(() =>
    expect(writes[0].body).toMatchObject({
      action: "EDIT",
      base_revision: 1,
      statement: "现在更喜欢生物",
    }),
  );
  await screen.findByText("已确认");
  expect(screen.getByText("使用中")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "遗忘" }));
  await waitFor(() =>
    expect(writes[1].body).toMatchObject({
      action: "FORGET",
      base_revision: 2,
    }),
  );
  await waitFor(() => expect(screen.queryByText("现在更喜欢生物")).toBeNull());
  fireEvent.click(screen.getByLabelText("显示已遗忘的条目"));
  expect(await screen.findByRole("button", { name: "重新记住" })).toBeTruthy();
});
it("can stop recall without disabling automatic collection", async () => {
  render(<AutomaticMemory settingsOpen />);
  fireEvent.click(await screen.findByLabelText("用于 AI 辅导"));
  await waitFor(() =>
    expect(writes[0].body).toMatchObject({
      auto_enabled: true,
      use_enabled: false,
      base_revision: 1,
    }),
  );
});

it("bulk selects history and submits only after explicit confirmation", async () => {
  const history = [
    { id: "session-1", title: "星空", message_count: 2 },
    { id: "session-2", title: "编程", message_count: 3 },
    { id: "session-3", title: "新对话", message_count: 0 },
  ];
  const fetchBefore = globalThis.fetch;
  vi.stubGlobal("fetch", vi.fn((input: string, init?: RequestInit) =>
    String(input).startsWith("/api/v1/conversations?")
      ? Promise.resolve(new Response(JSON.stringify(history), {
        headers: { "Content-Type": "application/json" },
      }))
      : fetchBefore(input, init),
  ));
  render(<AutomaticMemory />);
  fireEvent.click(await screen.findByRole("button", { name: "整理历史聊天" }));
  const dialog = within(screen.getByRole("dialog", { name: "整理历史聊天" }));
  const selectAll = await dialog.findByRole("button", { name: "全选" });
  const choices = dialog.getAllByRole("checkbox") as HTMLInputElement[];
  const submit = dialog.getByRole("button", { name: "开始整理所选聊天" }) as HTMLButtonElement;
  expect(choices.map(choice => choice.checked)).toEqual([false, false, false]);
  expect(submit.disabled).toBe(true);
  expect(writes).toHaveLength(0);

  fireEvent.click(selectAll);
  expect(choices.map(choice => choice.checked)).toEqual([true, true, true]);
  expect(dialog.getByText("已选 3 / 3 条聊天")).toBeTruthy();
  fireEvent.click(choices[1]);
  expect(dialog.getByText("已选 2 / 3 条聊天")).toBeTruthy();
  fireEvent.click(dialog.getByRole("button", { name: "全选" }));
  expect(choices.map(choice => choice.checked)).toEqual([true, true, true]);
  fireEvent.click(dialog.getByRole("button", { name: "取消全选" }));
  expect(choices.map(choice => choice.checked)).toEqual([false, false, false]);
  expect(submit.disabled).toBe(true);
  expect(writes).toHaveLength(0);

  fireEvent.click(dialog.getByRole("button", { name: "全选" }));
  fireEvent.click(submit);
  await waitFor(() => expect(writes).toEqual([{
    path: "/api/v1/growth/personal-memory/backfill",
    body: { session_ids: ["session-1", "session-2", "session-3"] },
  }]));
  expect(await screen.findByText("所选聊天已加入整理队列")).toBeTruthy();
});

it("marks expired and unconfirmed memories as excluded from tutoring", async () => {
  data.items[0].valid_until = "2000-01-01T00:00:00Z";
  render(<AutomaticMemory />);
  expect(await screen.findByText("已过期 · 不用于辅导")).toBeTruthy();
  cleanup();
  data.items[0].valid_until = null;
  data.items[0].status = "CANDIDATE";
  render(<AutomaticMemory />);
  expect(await screen.findByText(/更正或遗忘后的新表述也需要你确认/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "确认使用" })).toBeTruthy();
});

it("shows interrupted work honestly and allows an explicit retry", async () => {
  data.tasks = [{ id: "task-1", session_id: "session-1", status: "RETRY_REQUIRED",
    reason: "INTERRUPTED_UNCERTAIN", attempt: 1, updated_at: "2026-10-02T00:00:00Z" }];
  render(<AutomaticMemory />);
  fireEvent.click(await screen.findByRole("button", { name: "整理记录" }));
  expect(await screen.findByText(/是否已受理尚不确定/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "重试" }));
  await waitFor(() => expect(writes[0]).toMatchObject({
    path: "/api/v1/growth/personal-memory/tasks/task-1/events", body: { action: "RETRY" },
  }));
});

it("distinguishes empty memory from filter misses and hides unnecessary pagination", async () => {
  data.items = [];
  data.total = 0;
  render(<AutomaticMemory />);
  expect(await screen.findByText("还没有自动记忆")).toBeTruthy();
  expect(screen.queryByLabelText("记忆分页")).toBeNull();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "不存在" } });
  expect(await screen.findByText("没有找到匹配的记忆")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "清除筛选" }));
  expect(await screen.findByText("还没有自动记忆")).toBeTruthy();
});
it("restores the real setting after a rejected update", async () => {
  const fetchBefore = globalThis.fetch;
  vi.stubGlobal("fetch", vi.fn((input: string, init?: RequestInit) => {
    if (String(input).endsWith("/settings")) return Promise.resolve(new Response(JSON.stringify({ detail: "更新失败" }), { status: 503 }));
    return fetchBefore(input, init);
  }));
  render(<AutomaticMemory settingsOpen />);
  fireEvent.click(await screen.findByLabelText("用于 AI 辅导"));
  await waitFor(() => expect((screen.getByLabelText("用于 AI 辅导") as HTMLInputElement).checked).toBe(true));
  expect(screen.getAllByText("更新失败").length).toBeGreaterThan(0);
  expect(writes).toHaveLength(0);
});

it("shows loading failure with retry instead of claiming there is no memory", async () => {
  const fetchBefore = globalThis.fetch;
  let fail = true;
  vi.stubGlobal("fetch", vi.fn((input: string, init?: RequestInit) => fail
    ? Promise.resolve(new Response(JSON.stringify({ detail: "读取失败" }), { status: 503 }))
    : fetchBefore(input, init)));
  render(<AutomaticMemory />);
  expect(await screen.findByText("读取失败")).toBeTruthy();
  expect(screen.queryByText("还没有自动记忆")).toBeNull();
  fail = false;
  fireEvent.click(screen.getByRole("button", { name: "重新读取" }));
  expect(await screen.findByText("喜欢天文")).toBeTruthy();
  expect(screen.queryByText("读取失败")).toBeNull();
});
