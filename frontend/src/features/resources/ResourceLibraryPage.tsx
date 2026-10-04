import { PageHeading } from "../../app/layout/pageChrome";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { useAccount } from "../identity/AccountContext";
import { openCompanion } from "../companion/openCompanion";
import { addBookmark, listLibrary, removeBookmark, type LibraryCategory, type LibraryItem } from "../study/api";
import { LIBRARY_STAGES } from "../study/libraryNavigation";
import "./resource-library.css";

type Filter = "ALL" | LibraryCategory;
const categories: Array<[Filter, string]> = [
  ["ALL", "全部"], ["TEXTBOOK", "教材"], ["PICTUREBOOK", "绘本"], ["COURSE", "课程讲义"],
  ["ANIMATION", "动画讲解"], ["EXPERIMENT", "互动实验"], ["GAME", "趣味小游戏"], ["DOCUMENT", "文档课件"],
];
const labels = Object.fromEntries(categories) as Record<Filter, string>;

function BookCover({ label, tone, playable }: { label: string; tone: string; playable: boolean }) {
  return <div className="library-cover" data-tone={tone} aria-hidden="true">
    <svg viewBox="0 0 32 32" fill="none">{playable ? <><rect x="4" y="5" width="24" height="20" rx="3" stroke="currentColor" strokeWidth="1.5" /><path d="m13 10 8 5-8 5Z" fill="currentColor" /></> : <path d="M5 6h15a5 5 0 0 1 5 5v17H10a5 5 0 0 1-5-5V6Zm0 16h20M10 6v16M14 12h7M14 16h5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />}</svg>
    <span>{label}</span>
  </div>;
}

function LibrarySection({ title, count, children, rows }: { title: string; count: number; children: ReactNode; rows: boolean }) {
  if (!count) return null;
  return <section className="library-section" aria-label={title}>
    <header className="library-section-heading"><h2>{title}</h2><span>{count} 项</span></header>
    <div className={rows ? "library-material-list" : "library-book-grid"}>{children}</div>
  </section>;
}

export function ResourceLibraryPage() {
  const account = useAccount();
  const userId = account?.user.id;
  const [params, setParams] = useSearchParams();
  const applied = params.get("q")?.trim() ?? "";
  const filterValue = params.get("category") ?? (params.get("type") === "course" ? "COURSE" : null);
  const filter = categories.some(([value]) => value === filterValue) ? filterValue as Filter : "ALL";
  const stageValue = params.get("stage");
  const stage = LIBRARY_STAGES.some(([value]) => value === stageValue) ? stageValue! : "";
  const showExamples = params.get("include_examples") === "true";
  const returnTo = `/resources${params.size ? `?${params}` : ""}`;
  const [query, setQuery] = useState(applied);
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [bookmarkError, setBookmarkError] = useState("");
  const [busyBookmark, setBusyBookmark] = useState("");
  const [refresh, setRefresh] = useState(0);
  const contextKey = `${userId}:${applied}:${filter}:${stage}:${showExamples}`;
  const [catalogContext, setCatalogContext] = useState("");
  const moreController = useRef<AbortController | null>(null);
  const requestGeneration = useRef(0);
  // A return to the same account/filter is a new visit. Invalidate before
  // passive effects so an earlier visit cannot update its data or busy state.
  useLayoutEffect(() => {
    requestGeneration.current += 1;
    return () => { requestGeneration.current += 1; };
  }, [contextKey, refresh]);
  const displayedItems = catalogContext === contextKey ? items : [];
  const reading = loading || catalogContext !== contextKey;
  useEffect(() => setQuery(applied), [applied]);

  function updateFilters(values: { q?: string; category?: Filter; stage?: string; includeExamples?: boolean }) {
    const next = new URLSearchParams(params);
    if (next.get("type") === "course" && !next.has("category")) next.set("category", "COURSE");
    for (const [key, value] of Object.entries(values)) {
      const name = key === "includeExamples" ? "include_examples" : key;
      if (!value || value === "ALL") next.delete(name); else next.set(name, String(value));
    }
    next.delete("type");
    setParams(next);
  }

  useEffect(() => {
    const controller = new AbortController();
    const generation = requestGeneration.current;
    let active = true;
    const current = () => active && requestGeneration.current === generation;
    moreController.current?.abort();
    setLoading(true); setLoadingMore(false); setError(""); setBookmarkError(""); setBusyBookmark(""); setItems([]); setTotal(0); setOffset(0);
    void listLibrary({ q: applied, category: filter === "ALL" ? undefined : filter, stage: stage || undefined, includeExamples: showExamples }, controller.signal)
      .then((catalog) => {
        if (!current()) return;
        setCatalogContext(contextKey); setItems(catalog.items); setTotal(catalog.total); setOffset(catalog.offset + catalog.items.length);
      }).catch((caught: unknown) => {
        if (current() && !controller.signal.aborted) { setCatalogContext(contextKey); setError(caught instanceof Error ? caught.message : "教学资料暂时无法读取"); }
      }).finally(() => { if (current()) setLoading(false); });
    return () => { active = false; controller.abort(); moreController.current?.abort(); };
  }, [userId, applied, filter, stage, showExamples, refresh]);

  async function loadMore() {
    if (loadingMore) return;
    const generation = requestGeneration.current;
    const controller = new AbortController(); moreController.current = controller;
    setLoadingMore(true); setError("");
    try {
      const catalog = await listLibrary({ q: applied, category: filter === "ALL" ? undefined : filter, stage: stage || undefined, offset, includeExamples: showExamples }, controller.signal);
      if (requestGeneration.current !== generation) return;
      setItems((rows) => [...rows, ...catalog.items]); setTotal(catalog.total); setOffset(catalog.offset + catalog.items.length);
    } catch (caught) { if (requestGeneration.current === generation) setError(caught instanceof Error ? caught.message : "更多资料暂时无法读取"); }
    finally { if (requestGeneration.current === generation) setLoadingMore(false); }
  }

  async function toggle(item: LibraryItem) {
    if (busyBookmark || !item.can_bookmark || !["RESOURCE", "COURSE", "ANIMATION"].includes(item.kind)) return;
    const kind = item.kind as "RESOURCE" | "COURSE" | "ANIMATION";
    const generation = requestGeneration.current;
    setBusyBookmark(`${kind}:${item.id}`); setBookmarkError("");
    try {
      if (item.is_bookmarked) await removeBookmark(kind, item.id, "library");
      else await addBookmark(kind, item.id, "library");
      if (requestGeneration.current === generation) setItems((rows) => rows.map((row) => row.id === item.id && row.kind === kind ? { ...row, is_bookmarked: !item.is_bookmarked } : row));
    } catch (caught) { if (requestGeneration.current === generation) setBookmarkError(caught instanceof Error ? caught.message : "收藏状态未保存"); }
    finally { if (requestGeneration.current === generation) setBusyBookmark(""); }
  }

  function itemCard(item: LibraryItem) {
    const url = new URL(item.route, window.location.origin);
    url.searchParams.set("returnTo", returnTo);
    const href = `${url.pathname}${url.search}${url.hash}`;
    const label = labels[item.category];
    const stages = item.recommended_stages ?? [];
    const playable = ["ANIMATION", "EXPERIMENT", "GAME"].includes(item.category);
    const action = item.category === "ANIMATION" ? "打开讲解" : item.category === "EXPERIMENT" ? "打开实验" : item.category === "GAME" ? "开始体验" : item.category === "DOCUMENT" ? "打开资料" : "开始阅读";
    return <article className={`library-book-card${item.cover ? " library-picturebook" : ""}`} key={`${item.kind}:${item.id}`}>
      <a className="library-cover-link" href={href} aria-label={`打开${label}：${item.title}`}>{item.cover ? <img src={item.cover} alt={`${item.title}插图`} /> : <BookCover label={label} tone={playable ? "animation" : item.category === "COURSE" || item.category === "DOCUMENT" ? "course" : "book"} playable={playable} />}</a>
      <div className="library-book-copy">
        <p className="library-item-meta"><span className="library-format-tag" data-format={label}>{item.format}</span>{item.is_test_fixture ? " · 示例内容" : ""}{item.chapter_count != null ? ` · ${item.chapter_count} 个可读章节` : ""}{item.body_han_chars ? ` · 正文 ${(item.body_han_chars / 10000).toFixed(1)} 万字` : ""}</p>
        <h3><a href={href}>{item.title}</a></h3><p className="library-book-description" title={item.description}>{item.description}</p>
        <p className="library-stage-tags">适用：{stages.length ? stages.map((value) => LIBRARY_STAGES.find(([stageId]) => stageId === value)?.[1] ?? value).join("、") : "全部学段"}</p>
        {item.content_notice ? <p className="library-book-provenance">{item.content_notice}</p> : null}
        <div className="library-card-actions"><a href={href}>{action}<span aria-hidden="true"> →</span></a>{item.can_bookmark ? <button type="button" aria-label={`${item.is_bookmarked ? "取消收藏" : "收藏"}${item.title}`} aria-pressed={item.is_bookmarked} disabled={busyBookmark === `${item.kind}:${item.id}`} onClick={() => void toggle(item)}>{item.is_bookmarked ? "已收藏" : "收藏"}</button> : null}</div>
      </div>
    </article>;
  }

  return <main className="od-library" data-testid="resource-center">
    <PageHeading title="教学资料" />
    <div className="od-library-tools">
      <div className="library-search-line"><form role="search" onSubmit={(event) => { event.preventDefault(); updateFilters({ q: query.trim() }); }}>
        <label><span className="library-search-label">搜索教学资料</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索书名、课程或知识点" /></label>
        <label className="library-stage-filter"><span>适用学段</span><select value={stage} onChange={(event) => updateFilters({ stage: event.target.value })}><option value="">全部学段</option>{LIBRARY_STAGES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <button type="submit" disabled={reading}>搜索</button>
      </form><button type="button" onClick={() => openCompanion({ page_type: "library", visible_section: "教学资料", activity_type: "search", suggestedQuestion: "请帮我查找想学习的教学资料。" })}>问问老师</button></div>
      <div className="library-filter-line"><div className="od-library-filters" role="group" aria-label="内容类型">{categories.map(([value, label]) => <button key={value} type="button" aria-pressed={filter === value} onClick={() => updateFilters({ category: value })}>{label}</button>)}</div>
        <label className="library-example-switch"><input type="checkbox" checked={showExamples} onChange={(event) => updateFilters({ includeExamples: event.target.checked })} />显示演示内容</label><div className="library-results-meta" aria-live="polite">{reading ? "正在读取教学资料…" : `共 ${total} 项${applied ? ` · 搜索“${applied}”` : ""}`}</div>
      </div>
      {(applied || filter !== "ALL" || stage) ? <button type="button" className="library-clear-filters" onClick={() => { setQuery(""); setParams({}); }}>清除筛选</button> : null}
    </div>
    {reading ? <p role="status">正在整理资料…</p> : null}
    {error ? <div role="alert" className="od-library-error">{error} <button type="button" onClick={() => items.length ? void loadMore() : setRefresh((value) => value + 1)}>重试</button></div> : null}
    {bookmarkError ? <p role="alert" className="od-library-error">{bookmarkError}</p> : null}
    {!reading && !error && total === 0 ? <div className="od-library-empty"><h2>没有找到匹配内容</h2><p>试试更短的关键词，或选择其他分类、学段。</p><button type="button" onClick={() => { setQuery(""); setParams({}); }}>清除筛选</button></div> : null}
    {!reading ? categories.filter(([value]) => value !== "ALL").map(([value, label]) => {
      const rows = displayedItems.filter((item) => item.category === value);
      return <LibrarySection key={value} title={label} count={rows.length} rows={["ANIMATION", "EXPERIMENT", "GAME", "DOCUMENT"].includes(value)}>{rows.map(itemCard)}</LibrarySection>;
    }) : null}
    {!reading && offset < total ? <div className="library-load-more"><button type="button" className="secondary" disabled={loadingMore} onClick={() => void loadMore()}>{loadingMore ? "正在读取…" : `加载更多（已显示 ${displayedItems.length} / ${total} 项）`}</button></div> : null}
  </main>;
}
