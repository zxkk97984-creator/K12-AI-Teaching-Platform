import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ResourceLibraryPage } from "./ResourceLibraryPage";
import * as api from "../study/api";

let identity = { user: { id: "reader" }, profile: { stage: "SENIOR" } };
vi.mock("../identity/AccountContext", () => ({ useAccount: () => identity }));
vi.mock("../study/api", async (original) => ({
  ...await original<typeof api>(), listLibrary: vi.fn(), addBookmark: vi.fn(), removeBookmark: vi.fn(),
}));

function item(id: string, category: api.LibraryCategory = "ANIMATION", overrides: Partial<api.LibraryItem> = {}): api.LibraryItem {
  return { kind: "RESOURCE", id, title: id, description: "教学内容", route: `/resources/${id}?scope=library`, category,
    format: "MP4", recommended_stages: ["PRIMARY_LOWER", "PRIMARY_UPPER"], source_ids: [id],
    is_bookmarked: false, can_bookmark: true, is_test_fixture: false, chapter_count: null, body_han_chars: null,
    cover: null, content_notice: null, ...overrides };
}
const items = [item("教材", "TEXTBOOK", {kind: "COURSE", format: "Markdown", chapter_count: 12}), item("故事", "PICTUREBOOK", {kind: "PICTUREBOOK", can_bookmark: false}),
  item("课程", "COURSE", {kind: "COURSE"}), item("（html）讲解", "ANIMATION", {format:"HTML", route:"/interactive/html?scope=library"}),
  item("视频", "ANIMATION"), item("实验", "EXPERIMENT"), item("游戏", "GAME"), item("文档", "DOCUMENT")];
function catalog(rows = items, total = rows.length, offset = 0): api.LibraryCatalog { return { items: rows, total, limit: 100, offset, profile: "DEVELOPMENT" }; }
function Location() { const location = useLocation(); return <output data-testid="location">{location.pathname}{location.search}</output>; }
function Library() { return <><ResourceLibraryPage /><Location /></>; }
function open(path = "/resources") { return render(<MemoryRouter initialEntries={[path]}><Library /></MemoryRouter>); }

beforeEach(() => {
  identity = { user: { id: "reader" }, profile: { stage: "SENIOR" } };
  vi.mocked(api.listLibrary).mockReset().mockImplementation(async (options) => catalog(items.filter((row) => !options?.category || row.category === options.category)));
  vi.mocked(api.addBookmark).mockReset().mockResolvedValue({} as api.Bookmark);
  vi.mocked(api.removeBookmark).mockReset().mockResolvedValue();
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("shared teaching library", () => {
  it("uses the single shared catalog and seven mutually exclusive classifications", async () => {
    open();
    await screen.findByRole("heading", { name: "视频" });
    expect(screen.getByRole("heading", { name: "教学资料", level: 1 })).toBeTruthy();
    expect(screen.getAllByRole("group", { name: "内容类型" })[0].querySelectorAll("button")).toHaveLength(8);
    expect(screen.getByRole("heading", { name: "实验" }).closest("section")?.getAttribute("aria-label")).toBe("互动实验");
    expect(screen.getByRole("heading", { name: "游戏" }).closest("section")?.getAttribute("aria-label")).toBe("趣味小游戏");
    expect(screen.getByRole("heading", { name: "视频" }).closest("section")?.getAttribute("aria-label")).toBe("动画讲解");
    expect(screen.getByRole("combobox", { name: "适用学段" }).getAttribute("value")).toBeNull();
    expect((screen.getByRole("combobox", { name: "适用学段" }) as HTMLSelectElement).value).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "动画讲解" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "实验" })).toBeNull());
    expect(screen.getByRole("heading", { name: "视频" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "（html）讲解" })).toBeTruthy();
  });

  it("restores combined URL filters and keeps their exact return path on detail links", async () => {
    open("/resources?q=数据&category=ANIMATION&stage=PRIMARY_LOWER");
    await screen.findByRole("heading", { name: "视频" });
    expect(api.listLibrary).toHaveBeenCalledWith({ q: "数据", category: "ANIMATION", stage: "PRIMARY_LOWER", includeExamples: false }, expect.any(AbortSignal));
    const href = screen.getByRole("link", { name: "打开动画讲解：视频" }).getAttribute("href")!;
    const url = new URL(href, "http://localhost");
    expect(url.searchParams.get("scope")).toBe("library");
    expect(url.searchParams.get("returnTo")).toBe("/resources?q=%E6%95%B0%E6%8D%AE&category=ANIMATION&stage=PRIMARY_LOWER");
    fireEvent.click(screen.getByRole("button", { name: "清除筛选" }));
    await waitFor(() => expect(screen.getByTestId("location").textContent).toBe("/resources"));
    expect((screen.getByRole("searchbox", { name: "搜索教学资料" }) as HTMLInputElement).value).toBe("");
  });

  it("changes only the library filter when choosing a different school stage", async () => {
    open(); await screen.findByRole("heading", { name: "视频" });
    fireEvent.change(screen.getByRole("combobox", { name: "适用学段" }), { target: { value: "JUNIOR" } });
    await waitFor(() => expect(api.listLibrary).toHaveBeenLastCalledWith({ q: "", category: undefined, stage: "JUNIOR", includeExamples: false }, expect.any(AbortSignal)));
    expect(identity.profile.stage).toBe("SENIOR");
    expect(screen.getByTestId("location").textContent).toContain("stage=JUNIOR");
  });

  it("updates the examples checkbox, URL and shared request together and removes the filter when cleared", async () => {
    vi.mocked(api.listLibrary).mockImplementation(async (options) => catalog(options?.includeExamples ? [...items, item("演示课", "COURSE", {is_test_fixture: true})] : items));
    open(); await screen.findByRole("heading", {name: "视频"});
    const examples = screen.getByRole("checkbox", {name: "显示演示内容"}) as HTMLInputElement;
    fireEvent.click(examples);
    await screen.findByRole("heading", {name: "演示课"});
    expect(examples.checked).toBe(true);
    expect(screen.getByTestId("location").textContent).toBe("/resources?include_examples=true");
    expect(api.listLibrary).toHaveBeenLastCalledWith(expect.objectContaining({includeExamples: true}), expect.any(AbortSignal));
    fireEvent.click(examples);
    await waitFor(() => expect(screen.queryByRole("heading", {name: "演示课"})).toBeNull());
    expect(examples.checked).toBe(false);
    expect(screen.getByTestId("location").textContent).toBe("/resources");
    expect(api.listLibrary).toHaveBeenLastCalledWith(expect.objectContaining({includeExamples: false}), expect.any(AbortSignal));
  });

  it("uses the server total and loads items beyond the first 100", async () => {
    const first = Array.from({ length: 100 }, (_, index) => item(`视频 ${index}`));
    vi.mocked(api.listLibrary).mockResolvedValueOnce(catalog(first, 101)).mockResolvedValueOnce(catalog([item("最后一项")], 101, 100));
    open(); await screen.findByRole("button", { name: "加载更多（已显示 100 / 101 项）" });
    expect(screen.getByText("共 101 项")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "加载更多（已显示 100 / 101 项）" }));
    await screen.findByRole("heading", { name: "最后一项" });
    expect(api.listLibrary).toHaveBeenLastCalledWith({ q: "", category: undefined, stage: undefined, offset: 100, includeExamples: false }, expect.any(AbortSignal));
    expect(screen.queryByRole("button", { name: /加载更多/ })).toBeNull();
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(101);
  });

  it("removes the current user's aggregate bookmark through library scope", async () => {
    vi.mocked(api.listLibrary).mockResolvedValueOnce(catalog([item("共用视频", "ANIMATION", { is_bookmarked: true, source_ids: ["lower-id", "upper-id"] })]));
    open(); await screen.findByRole("button", { name: "取消收藏共用视频" });
    fireEvent.click(screen.getByRole("button", { name: "取消收藏共用视频" }));
    await screen.findByRole("button", { name: "收藏共用视频" });
    expect(api.removeBookmark).toHaveBeenCalledWith("RESOURCE", "共用视频", "library");
    expect(api.addBookmark).not.toHaveBeenCalled();
  });

  it("preserves all materials after a bookmark failure", async () => {
    vi.mocked(api.addBookmark).mockRejectedValueOnce(new Error("收藏未保存"));
    open(); await screen.findByRole("heading", { name: "文档" });
    fireEvent.click(screen.getByRole("button", { name: "收藏文档" }));
    await screen.findByText("收藏未保存");
    expect(screen.getByRole("heading", { name: "视频" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "文档" })).toBeTruthy();
  });

  it("aborts the old request and ignores its late response when accounts change", async () => {
    let resolveOld!: (value: api.LibraryCatalog) => void;
    vi.mocked(api.listLibrary).mockReturnValueOnce(new Promise((resolve) => { resolveOld = resolve; })).mockResolvedValueOnce(catalog([item("新账号资料")]));
    const view = open();
    const oldSignal = vi.mocked(api.listLibrary).mock.calls[0][1]!;
    identity = { user: { id: "different" }, profile: { stage: "PRIMARY_LOWER" } };
    view.rerender(<MemoryRouter initialEntries={["/resources"]}><Library /></MemoryRouter>);
    await screen.findByRole("heading", { name: "新账号资料" });
    expect(oldSignal.aborted).toBe(true);
    resolveOld(catalog([item("旧账号资料", "ANIMATION", { is_bookmarked: true })]));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "旧账号资料" })).toBeNull());
  });
  it.each(["pending", "saved"] as const)("ignores an old bookmark completion after returning to an account with a %s new write", async (newWrite) => {
    let resolveRemoval!: () => void;
    let resolveAddition!: (value: api.Bookmark) => void;
    vi.mocked(api.removeBookmark).mockReturnValueOnce(new Promise((resolve) => { resolveRemoval = resolve; }));
    vi.mocked(api.addBookmark).mockReturnValueOnce(new Promise((resolve) => { resolveAddition = resolve; }));
    vi.mocked(api.listLibrary).mockResolvedValueOnce(catalog([item("共用视频", "ANIMATION", { is_bookmarked: true })]))
      .mockResolvedValueOnce(catalog([item("其他账号资料")]))
      .mockResolvedValueOnce(catalog([item("共用视频", "ANIMATION", { is_bookmarked: false })]));
    const view = open();
    fireEvent.click(await screen.findByRole("button", { name: "取消收藏共用视频" }));
    identity = { user: { id: "different" }, profile: { stage: "PRIMARY_LOWER" } };
    view.rerender(<MemoryRouter><Library /></MemoryRouter>);
    await screen.findByRole("heading", { name: "其他账号资料" });
    identity = { user: { id: "reader" }, profile: { stage: "SENIOR" } };
    view.rerender(<MemoryRouter><Library /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: "收藏共用视频" }));
    if (newWrite === "saved") {
      await act(async () => resolveAddition({} as api.Bookmark));
      await screen.findByRole("button", { name: "取消收藏共用视频" });
    }
    await act(async () => resolveRemoval());
    if (newWrite === "pending") {
      expect((screen.getByRole("button", { name: "收藏共用视频" }) as HTMLButtonElement).disabled).toBe(true);
      await act(async () => resolveAddition({} as api.Bookmark));
    }
    expect(screen.getByRole("button", { name: "取消收藏共用视频" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("ignores an old load-more response and busy cleanup after returning to the same filters", async () => {
    let resolveOld!: (value: api.LibraryCatalog) => void;
    let resolveNew!: (value: api.LibraryCatalog) => void;
    vi.mocked(api.listLibrary).mockResolvedValueOnce(catalog([item("第一页")], 2))
      .mockReturnValueOnce(new Promise((resolve) => { resolveOld = resolve; }))
      .mockResolvedValueOnce(catalog([item("其他筛选", "DOCUMENT")]))
      .mockResolvedValueOnce(catalog([item("新第一页")], 2))
      .mockReturnValueOnce(new Promise((resolve) => { resolveNew = resolve; }));
    open();
    fireEvent.click(await screen.findByRole("button", { name: "加载更多（已显示 1 / 2 项）" }));
    const oldSignal = vi.mocked(api.listLibrary).mock.calls[1][1]!;
    fireEvent.click(screen.getByRole("button", { name: "文档课件" }));
    await screen.findByRole("heading", { name: "其他筛选" });
    fireEvent.click(screen.getByRole("button", { name: "全部" }));
    await screen.findByRole("heading", { name: "新第一页" });
    fireEvent.click(screen.getByRole("button", { name: "加载更多（已显示 1 / 2 项）" }));
    expect(oldSignal.aborted).toBe(true);
    await act(async () => resolveOld(catalog([item("过期第二页")], 2, 1)));
    expect(screen.queryByRole("heading", { name: "过期第二页" })).toBeNull();
    expect((screen.getByRole("button", { name: "正在读取…" }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => resolveNew(catalog([item("新第二页")], 2, 1)));
    expect(screen.getByRole("heading", { name: "新第二页" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /加载更多/ })).toBeNull();
  });

});
