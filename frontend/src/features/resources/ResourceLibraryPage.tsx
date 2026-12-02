import { PageHeading } from "../../app/layout/pageChrome";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { useAccount } from "../identity/AccountContext";
import { SearchField } from "../../shared/SearchField";
import { addBookmark, listLibrary, removeBookmark, type LibraryCatalog, type LibraryCategory, type LibraryItem } from "../study/api";
import { LIBRARY_STAGES } from "../study/libraryNavigation";
import { peekCached, setCached } from "../../shared/cache/readCache";
import "./resource-library.css";

type Filter = "ALL" | LibraryCategory;
const categories: Array<[Filter, string]> = [
  ["ALL", "全部"], ["TEXTBOOK", "教材"], ["PICTUREBOOK", "绘本"], ["COURSE", "课程讲义"],
  ["ANIMATION", "动画讲解"], ["EXPERIMENT", "互动实验"], ["GAME", "趣味小游戏"], ["DOCUMENT", "文档课件"],
];
const labels = Object.fromEntries(categories) as Record<Filter, string>;

const HTML_TITLE_PREFIX = /^[（(]\s*html\s*[）)]\s*/i;
function cleanDisplayTitle(title: string): string {
  const stripped = title.replace(HTML_TITLE_PREFIX, "").trim();
  return stripped || title;
}

function CategoryGlyph({ category }: { category: LibraryCategory }) {
  const common = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (category === "ANIMATION") return <svg {...common}><rect x="3" y="4.5" width="18" height="15" rx="3" /><path d="m10 9 5.5 3-5.5 3z" fill="currentColor" stroke="none" /></svg>;
  if (category === "EXPERIMENT") return <svg {...common}><path d="M9 3h6M10 3v5.2L5.4 17a2.5 2.5 0 0 0 2.2 3.7h8.8a2.5 2.5 0 0 0 2.2-3.7L14 8.2V3" /><path d="M8 15h8" /></svg>;
  if (category === "GAME") return <svg {...common}><path d="M6.5 8.5h11a3.5 3.5 0 0 1 3.4 4.3l-.9 4a2.2 2.2 0 0 1-3.7 1.1L14.5 16h-5l-1.8 1.9A2.2 2.2 0 0 1 4 16.8l-.9-4a3.5 3.5 0 0 1 3.4-4.3Z" /><path d="M8 11v3M6.5 12.5h3" /><circle cx="15.5" cy="11.5" r=".7" fill="currentColor" /><circle cx="17.5" cy="13.5" r=".7" fill="currentColor" /></svg>;
  if (category === "PICTUREBOOK") return <svg {...common}><path d="M3.5 6.5A2.5 2.5 0 0 1 6 4h4.5A2.5 2.5 0 0 1 13 6.5v13a2 2 0 0 0-2-2H6a2.5 2.5 0 0 1-2.5-2.5z" /><path d="M20.5 6.5A2.5 2.5 0 0 0 18 4h-4.5A2.5 2.5 0 0 0 11 6.5v13a2 2 0 0 1 2-2h5a2.5 2.5 0 0 0 2.5-2.5z" /></svg>;
  if (category === "COURSE") return <svg {...common}><rect x="4" y="3.5" width="16" height="17" rx="2.5" /><path d="M8 8.5h8M8 12.5h8M8 16.5h5" /></svg>;
  if (category === "DOCUMENT") return <svg {...common}><path d="M6.5 3.5h7.5l4 4v13a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 5 20.5v-15.5a1.5 1.5 0 0 1 1.5-1.5Z" /><path d="M14 3.5V8h4M8.5 12h7M8.5 16h5" /></svg>;
  return <svg {...common}><path d="M5 4.5h11.5A2.5 2.5 0 0 1 19 7v12.5H7.5A2.5 2.5 0 0 1 5 17V4.5Z" /><path d="M5 16.5h14M9 4.5v12M12 9h4M12 12.5h3" /></svg>;
}

function BookCover({ label, category }: { label: string; category: LibraryCategory }) {
  return <div className="library-cover" data-tone={category.toLowerCase()} aria-hidden="true">
    <span className="library-cover-glyph"><CategoryGlyph category={category} /></span>
    <span>{label}</span>
  </div>;
}

function LibrarySection({ category, title, count, children }: { category: LibraryCategory; title: string; count: number; children: ReactNode }) {
  if (!count) return null;
  return <section className="library-section" aria-label={title}>
    <header className="library-section-heading">
      <div className="library-section-title">
        <span className="library-section-icon" data-tone={category.toLowerCase()} aria-hidden="true"><CategoryGlyph category={category} /></span>
        <h2>{title}</h2>
      </div>
      <span className="library-section-count">{count} 项</span>
    </header>
    <div className="library-book-grid">{children}</div>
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

  const returnTo = `/resources${params.size ? `?${params}` : ""}`;
  const contextKey = `${userId}:${applied}:${filter}:${stage}`;
  const cacheKey = `library:${contextKey}`;
  const initialCatalog = peekCached<LibraryCatalog>(cacheKey)?.data ?? null;
  const [query, setQuery] = useState(applied);
  const [items, setItems] = useState<LibraryItem[]>(() => initialCatalog?.items ?? []);
  const [total, setTotal] = useState(() => initialCatalog?.total ?? 0);
  const [offset, setOffset] = useState(() => initialCatalog ? initialCatalog.offset + initialCatalog.items.length : 0);
  const [loading, setLoading] = useState(() => !initialCatalog);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [bookmarkError, setBookmarkError] = useState("");
  const [busyBookmark, setBusyBookmark] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [catalogContext, setCatalogContext] = useState(() => initialCatalog ? contextKey : "");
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
  useEffect(() => {
    if (!params.has("include_examples")) return;
    const next = new URLSearchParams(params);
    next.delete("include_examples");
    setParams(next, { replace: true });
  }, [params, setParams]);

  function updateFilters(values: { q?: string; category?: Filter; stage?: string }) {
    const next = new URLSearchParams(params);
    if (next.get("type") === "course" && !next.has("category")) next.set("category", "COURSE");
    for (const [key, value] of Object.entries(values)) {
      if (!value || value === "ALL") next.delete(key); else next.set(key, String(value));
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
    const cached = refresh === 0 ? peekCached<LibraryCatalog>(cacheKey) : null;
    if (cached) {
      setCatalogContext(contextKey);
      setItems(cached.data.items);
      setTotal(cached.data.total);
      setOffset(cached.data.offset + cached.data.items.length);
      setLoading(false);
    } else {
      setLoading(true);
      setItems([]);
      setTotal(0);
      setOffset(0);
    }
    setLoadingMore(false); setError(""); setBookmarkError(""); setBusyBookmark("");
    void listLibrary({ q: applied, category: filter === "ALL" ? undefined : filter, stage: stage || undefined, includeExamples: true }, controller.signal)
      .then((catalog) => {
        if (!current()) return;
        setCached(cacheKey, catalog, { staleTimeMs: 30_000, maxAgeMs: 5 * 60_000 });
        setCatalogContext(contextKey); setItems(catalog.items); setTotal(catalog.total); setOffset(catalog.offset + catalog.items.length);
      }).catch((caught: unknown) => {
        if (current() && !controller.signal.aborted && !cached) { setCatalogContext(contextKey); setError(caught instanceof Error ? caught.message : "教学资料暂时无法读取"); }
      }).finally(() => { if (current()) setLoading(false); });
    return () => { active = false; controller.abort(); moreController.current?.abort(); };
  }, [userId, applied, filter, stage, refresh, cacheKey, contextKey]);

  async function loadMore() {
    if (loadingMore) return;
    const generation = requestGeneration.current;
    const controller = new AbortController(); moreController.current = controller;
    setLoadingMore(true); setError("");
    try {
      const catalog = await listLibrary({ q: applied, category: filter === "ALL" ? undefined : filter, stage: stage || undefined, offset, includeExamples: true }, controller.signal);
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
      if (requestGeneration.current === generation) {
        setItems((rows) => {
          const updated = rows.map((row) => row.id === item.id && row.kind === kind ? { ...row, is_bookmarked: !item.is_bookmarked } : row);
          const cached = peekCached<LibraryCatalog>(cacheKey);
          if (cached) setCached(cacheKey, { ...cached.data, items: updated }, { staleTimeMs: 30_000, maxAgeMs: 5 * 60_000 });
          return updated;
        });
      }
    } catch (caught) { if (requestGeneration.current === generation) setBookmarkError(caught instanceof Error ? caught.message : "收藏状态未保存"); }
    finally { if (requestGeneration.current === generation) setBusyBookmark(""); }
  }

  function itemCard(item: LibraryItem) {
    const url = new URL(item.route, window.location.origin);
    url.searchParams.set("returnTo", returnTo);
    const href = `${url.pathname}${url.search}${url.hash}`;
    const label = labels[item.category];
    const displayTitle = cleanDisplayTitle(item.title);
    const stages = item.recommended_stages ?? [];
    const stageLabels = stages.length
      ? stages.map((value) => LIBRARY_STAGES.find(([stageId]) => stageId === value)?.[1] ?? value)
      : ["全部学段"];
    const action = item.category === "ANIMATION" ? "打开讲解" : item.category === "EXPERIMENT" ? "打开实验" : item.category === "GAME" ? "开始体验" : item.category === "DOCUMENT" ? "打开资料" : "开始阅读";
    return <article className={`library-book-card${item.cover ? " library-picturebook" : ""}`} key={`${item.kind}:${item.id}`}>
      <a className="library-cover-link" href={href} aria-label={`打开${label}：${displayTitle}`}>{item.cover ? <img src={item.cover} alt={`${displayTitle}插图`} loading="lazy" decoding="async" /> : <BookCover label={label} category={item.category} />}</a>
      <div className="library-book-copy">
        <p className="library-item-meta">
          <span className="library-format-tag" data-format={label} data-tone={item.category.toLowerCase()}>{item.format}</span>
          {item.is_test_fixture ? <span className="library-meta-note">示例内容</span> : null}
          {item.chapter_count != null ? <span className="library-meta-stat">{item.chapter_count} 个可读章节</span> : null}
          {item.body_han_chars ? <span className="library-meta-stat">正文 {(item.body_han_chars / 10000).toFixed(1)} 万字</span> : null}
        </p>
        <h3><a href={href} title={displayTitle}>{displayTitle}</a></h3>
        <p className="library-book-description" title={item.description}>{item.description}</p>
        <div className="library-stage-tags" aria-label={`适用学段：${stageLabels.join("、")}`}>
          <span className="library-stage-prefix">适用</span>
          {stageLabels.map((stageName) => <span key={stageName} className="library-stage-pill">{stageName}</span>)}
        </div>
        {item.content_notice ? <p className="library-book-provenance">{item.content_notice}</p> : null}
        <div className="library-card-actions">
          <a className="library-open-cta" href={href}>{action}<span aria-hidden="true"> →</span></a>
          {item.can_bookmark ? <button type="button" className="library-bookmark-btn" aria-label={`${item.is_bookmarked ? "取消收藏" : "收藏"}${displayTitle}`} aria-pressed={item.is_bookmarked} disabled={busyBookmark === `${item.kind}:${item.id}`} onClick={() => void toggle(item)}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill={item.is_bookmarked ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m12 3.5 2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17.4 6.6 20.3l1-6.1-4.4-4.3 6.1-.9z" /></svg>
            <span>{item.is_bookmarked ? "已收藏" : "收藏"}</span>
          </button> : null}
        </div>
      </div>
    </article>;
  }

  return <main className="od-library" data-testid="resource-center">
    <PageHeading title="教学资料" />
    <div className="od-library-tools">
      <div className="library-search-line"><form role="search" onSubmit={(event) => { event.preventDefault(); updateFilters({ q: query.trim() }); }}>
        <SearchField
          label="搜索教学资料"
          placeholder="搜索书名、课程或知识点"
          value={query}
          onChange={setQuery}
          onClear={() => updateFilters({ q: "" })}
          submit
          disabled={reading}
        />
        <label className="library-stage-filter"><span>适用学段</span><select value={stage} onChange={(event) => updateFilters({ stage: event.target.value })}><option value="">全部学段</option>{LIBRARY_STAGES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      </form>
      {(applied || filter !== "ALL" || stage) ? <button type="button" className="library-clear-filters" onClick={() => { setQuery(""); setParams({}); }}>清除筛选</button> : null}
      </div>
      <div className="library-filter-line"><div className="od-library-filters" role="group" aria-label="内容类型">{categories.map(([value, label]) => <button key={value} type="button" aria-pressed={filter === value} onClick={() => updateFilters({ category: value })}>{label}</button>)}</div>
        <div className="library-results-meta" aria-live="polite">{reading ? "正在读取教学资料…" : `共 ${total} 项${applied ? ` · 搜索“${applied}”` : ""}`}</div>
      </div>
    </div>
    {reading ? <p className="library-status-banner" role="status">正在整理资料…</p> : null}
    {error ? <div role="alert" className="od-library-error">{error} <button type="button" onClick={() => items.length ? void loadMore() : setRefresh((value) => value + 1)}>重试</button></div> : null}
    {bookmarkError ? <p role="alert" className="od-library-error">{bookmarkError}</p> : null}
    {!reading && !error && total === 0 ? <div className="od-library-empty"><h2>没有找到匹配内容</h2><p>试试更短的关键词，或选择其他分类、学段。</p><button type="button" onClick={() => { setQuery(""); setParams({}); }}>清除筛选</button></div> : null}
    {!reading ? categories.filter(([value]) => value !== "ALL").map(([value, label]) => {
      const rows = displayedItems.filter((item) => item.category === value);
      return <LibrarySection key={value} category={value as LibraryCategory} title={label} count={rows.length}>{rows.map(itemCard)}</LibrarySection>;
    }) : null}
    {!reading && offset < total ? <div className="library-load-more"><button type="button" className="secondary" disabled={loadingMore} onClick={() => void loadMore()}>{loadingMore ? "正在读取…" : `加载更多（已显示 ${displayedItems.length} / ${total} 项）`}</button></div> : null}
  </main>;
}
