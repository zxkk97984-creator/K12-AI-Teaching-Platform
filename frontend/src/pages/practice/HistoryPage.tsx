import { useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { PageHeading } from "../../app/layout/pageChrome";
import { navigate } from "../../features/identity/session";
import type { QuizSessionDTO } from "../../features/quiz/types";
import { HISTORY_SEARCH_MAX_LENGTH, historyLocation, historySearchTerm, practiceDate, quizTitle } from "./navigation";
import { PracticeStatus } from "./PracticeContentCard";
import { quizHref, usePracticeData } from "./usePracticeData";
import { WrongQuestionsPage } from "./WrongQuestionsPage";
import { QuizGenerationProgress } from "../../features/conversation/QuizGenerationProgress";
import { SearchField } from "../../shared/SearchField";
import { BackLink } from "../../shared/ui/BackLink";
import "./stage-practice.css";

export function HistoryPage() {
  const { search } = useLocation();
  if (["games", "interactive"].includes(new URLSearchParams(search).get("type") ?? "")) return <Navigate to={historyLocation(new URLSearchParams(search))} replace />;
  if (new URLSearchParams(search).get("tab") === "wrong") return <main className="practice-hub"><PageHeading title="错题回顾" /><nav className="practice-hub-nav"><BackLink href="/history" label="返回历史记录" /></nav><WrongQuestionsPage /></main>;
  return <PracticeHistory />;
}

function PracticeHistory() {
  const { search, key: locationKey } = useLocation();
  const query = new URLSearchParams(search);
  const status = ["active", "completed"].includes(query.get("status") ?? "") ? query.get("status")! : "all";
  const keyword = historySearchTerm(query.get("q"));
  // A new navigation restores the applied query, never an old input draft.
  const [searchDraft, setSearchDraft] = useState({ locationKey, value: keyword });
  if (searchDraft.locationKey !== locationKey) setSearchDraft({ locationKey, value: keyword });
  const searchText = searchDraft.locationKey === locationKey ? searchDraft.value : keyword;
  const setSearchText = (value: string) => setSearchDraft({ locationKey, value });
  const favoriteOnly = query.get("favorite") === "1";
  const data = usePracticeData(true);
  const favoriteCount = data.quizzes.filter(item => item.is_favorite).length;
  const filters = new URLSearchParams();
  if (status !== "all") filters.set("status", status);
  if (favoriteOnly) filters.set("favorite", "1");
  if (keyword) filters.set("q", keyword);
  const returnTo = `/history${filters.size ? `?${filters}` : ""}`;
  const change = (values: Record<string, string>) => {
    const next = new URLSearchParams(filters);
    for (const [key, value] of Object.entries(values)) {
      const remove = key === "q" ? !value : value === "all" || value === "0";
      if (remove) next.delete(key); else next.set(key, value);
    }
    navigate(`/history${next.size ? `?${next}` : ""}`);
  };
  const matches = (value: string) => status === "all" || value === ({ active: "ACTIVE", completed: "COMPLETED" } as Record<string, string>)[status];
  const normalizedKeyword = keyword.normalize("NFKC").toLocaleLowerCase();
  const matchesTitle = (title: string) => title.normalize("NFKC").toLocaleLowerCase().includes(normalizedKeyword);
  const records = data.quizzes.filter(item => matches(item.status) && (!favoriteOnly || item.is_favorite) && matchesTitle(quizTitle(item)))
    .map(item => ({item,time:item.completed_at ?? item.created_at}))
    .sort((a,b) => (Date.parse(b.time) || 0) - (Date.parse(a.time) || 0));

  function row(record: {item: QuizSessionDTO; time: string}) {
    const item = record.item;
    const completed = item.status === "COMPLETED";
    const total = Math.max(item.progress.total, 1);
    const answered = Math.min(Math.max(item.progress.answered, 0), total);
    const progressLabel = `已完成 ${item.progress.answered} 题，共 ${item.progress.total} 题`;
    return <article className="history-record-row" data-testid="practice-list-row" data-record-kind="quiz" data-record-id={item.id} data-status={item.status}>
      <div className="history-record-content">
        <span className="history-record-icon" data-status={item.status} aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M7 3.5h7l4 4V20a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z"/><path d="M14 3.5V8h4M9 12h6M9 16h4"/></svg></span>
        <h2 title={quizTitle(item)}><a className="history-record-title-link" href={quizHref(item, returnTo)}>{quizTitle(item)}</a></h2>
      </div>
      <div className="history-record-state">
        <PracticeStatus completed={completed}>{completed ? "已完成" : "进行中"}</PracticeStatus>
        <div className="history-record-progress">
          <progress value={answered} max={total} aria-label={progressLabel} />
          <span>{item.progress.answered}/{item.progress.total} 题{completed ? ` · 答对 ${item.progress.correct}` : ""}</span>
        </div>
      </div>
      <time className="history-record-time" dateTime={record.time}>{practiceDate(record.time)}</time>
      <div className="history-record-actions" data-pet-avoid>
        {completed ? <button type="button" className="secondary history-repeat" aria-label="再练一次" title="再练一次" disabled={data.busy !== null} onClick={() => void data.mutate(item.id, "repeat", returnTo)}><span className="history-repeat-label">再练一次</span><span className="history-repeat-icon" aria-hidden="true">↻</span></button> : <span className="history-action-spacer" aria-hidden="true" />}
        <a className={`practice-primary-link history-record-primary${completed ? " is-outline" : ""}`} href={quizHref(item, returnTo)}>{completed ? "查看结果" : "继续练习"}</a>
        <button type="button" className="history-favorite" aria-label={`${item.is_favorite ? "取消收藏" : "收藏记录"}：${quizTitle(item)}`} title={item.is_favorite ? "已收藏，点击取消收藏" : "未收藏，点击收藏"} aria-pressed={Boolean(item.is_favorite)} disabled={data.busy !== null} onClick={() => void data.mutate(item.id, "favorite", returnTo, item.is_favorite)}>{item.is_favorite ? "★" : "☆"}</button>
      </div>
    </article>;
  }

  const recordCount = data.loading ? "正在读取…" : data.errors.length ? "读取失败" : `${records.length} 条记录`;
  const hasFilters = Boolean(keyword || searchText || status !== "all" || favoriteOnly);
  const clearFilters = () => {
    setSearchText("");
    if (filters.size) navigate("/history");
  };
  return <main className="practice-hub practice-history-page" data-testid="practice-history" aria-label="历史记录">
    <PageHeading title="历史记录" />
    <div className="history-toolbar">
      <form
        className="history-search"
        role="search"
        aria-label="历史记录查询"
        onSubmit={event => {
          event.preventDefault();
          const value = historySearchTerm(searchText);
          setSearchText(value);
          if (value !== keyword) change({ q: value });
        }}
      >
        <SearchField
          label="搜索历史记录" placeholder="搜索题组名称" maxLength={HISTORY_SEARCH_MAX_LENGTH}
          value={searchText} submit
          onChange={value => {
            setSearchText(value);
            if (!value && keyword) change({ q: "" });
          }}
        />
      </form>
      <div className="history-filters" role="group" aria-label="记录筛选">
        <div className="history-scope" role="group" aria-label="题组范围">
          <button type="button" className="secondary" aria-pressed={!favoriteOnly} onClick={() => change({ favorite: "0" })}>全部</button>
          <button type="button" className="secondary" aria-pressed={favoriteOnly} title={`${favoriteCount} 条收藏`} onClick={() => change({ favorite: "1" })}>
            我的收藏
            {favoriteCount ? <span className="history-scope-count" aria-hidden="true">{favoriteCount}</span> : null}
          </button>
        </div>
        <select className="history-status" aria-label="完成状态" value={status} onChange={event => change({ status: event.target.value })}><option value="all">全部状态</option><option value="active">进行中</option><option value="completed">已完成</option></select>
      </div>
      <a className="history-wrong-link" href="/history?tab=wrong"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 3.5h12v17H6a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2Z"/><path d="M8 8h6M8 12h6M8 16h3"/></svg><span>错题回顾</span></a>
      <button type="button" className="secondary history-reset" disabled={!hasFilters} onClick={clearFilters}>
        <span aria-hidden="true">↶</span>清空筛选
      </button>
    </div>
    {data.errors.length ? <div role="alert" className="practice-error">{data.errors.join("；")}。<button type="button" className="secondary" onClick={data.reload}>重试读取</button></div> : null}
    {data.actionError ? <p role="alert" className="practice-error">{data.actionError}</p> : null}
    {data.jobs.length > 0 ? (
      <section className="history-jobs" data-testid="history-generation-jobs" aria-label="正在生成的练习">
        <div className="history-jobs-head">
          <h2>出题进度</h2>
          <span>后台持续保存已生成的题目，离开页面不会丢失</span>
        </div>
        <ul className="history-jobs-list">
          {data.jobs.map((job) => {
            const title = job.request_summary?.topic || "AI 定制练习";
            const total = job.request_summary?.count;
            const generated = job.request_summary?.generated_count ?? 0;
            const active = job.status === "QUEUED" || job.status === "RUNNING";
            return (
              <li key={job.id} className="history-job-card" data-status={job.status}>
                <div className="history-job-title">
                  <strong>{title}</strong>
                  <time>{practiceDate(job.created_at)}</time>
                </div>
                {active ? (
                  <QuizGenerationProgress job={job} />
                ) : (
                  <div className="history-job-failed">
                    <span>
                      本次出题未完成（已保留 {generated}/{total ?? "?"} 题）
                      {job.error_detail ? `：${job.error_detail}` : ""}
                    </span>
                    <button
                      type="button"
                      className="secondary"
                      disabled={data.busy === job.id}
                      onClick={() => void data.retryJob(job.id)}
                    >
                      {data.busy === job.id ? "正在重试…" : "继续补齐剩余题目"}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    ) : null}
    <section className="history-records" aria-label="历史记录列表">
      <div className="history-columns">
        <div className="history-column-title"><span>题组</span><span className="history-count" aria-live="polite">{recordCount}</span></div>
        <span>状态与进度</span><span>时间</span><span>操作</span>
      </div>
      {!data.loading ? records.length ? <ol>{records.map(record => <li key={record.item.id}>{row(record)}</li>)}</ol> : !data.errors.length ? <div className="practice-empty history-empty"><span>{keyword ? "没有找到匹配名称的记录。" : "没有符合筛选的记录。"}</span>{keyword || status !== "all" || favoriteOnly ? <button type="button" className="secondary" onClick={() => navigate("/history")}>清除筛选</button> : <a href="/resources">选择学习内容 →</a>}</div> : null : <div className="history-loading" role="status">正在读取历史记录…</div>}
    </section>
  </main>;
}
