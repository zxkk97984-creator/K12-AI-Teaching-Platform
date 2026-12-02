import { PageHeading } from "../../app/layout/pageChrome";
import ReactMarkdown from "react-markdown";
import { StatePanel } from "../../shared/ui/state";
import { SearchField } from "../../shared/SearchField";
import { CodeEditor } from "./CodeEditor";
import { CodeLabBackButton } from "./CodeLabBackButton";
import type { CodeRunDetail, CodeRunSummary } from "./types";
import { formatScore, runScoreScale } from "./types";

type ListProps = {
  items: CodeRunSummary[];
  total: number;
  offset: number;
  limit: number;
  loading: boolean;
  error: string;
  query: string;
  taskFilter: string;
  purpose: string;
  scopeKind: string;
  actionError: string;
  onQueryChange: (value: string) => void;
  onPurpose: (value: string) => void;
  onScopeKind: (value: string) => void;
  onSearch: () => void;
  onPage: (page: number) => void;
  onClear: () => void;
  onRetry: () => void;
  onOpen: (runId: string) => void;
  onTab: (tab: "bank" | "favorites" | "history") => void;
  onPrevious: () => void;
};

function dateLabel(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function statusLabel(status: string): string {
  const labels: Record<string, string> = {
    QUEUED: "等待运行",
    RUNNING: "正在运行",
    SUCCEEDED: "代码执行完成",
    FAILED: "代码执行异常",
    TIMEOUT: "运行超时",
    OUTPUT_LIMIT: "输出超过限制",
    UNAVAILABLE: "运行环境不可用",
    SYSTEM_ERROR: "系统异常，未形成判分",
    CANCELLED: "已取消",
    PASSED: "已通过",
    PARTIAL: "部分通过",
    NOT_VERIFIED: "未判分",
  };
  return labels[status] ?? status;
}

export function CodeLabHistory({
  items,
  total,
  offset,
  limit,
  loading,
  error,
  query,
  taskFilter,
  purpose,
  scopeKind,
  actionError,
  onQueryChange,
  onPurpose,
  onScopeKind,
  onSearch,
  onPage,
  onClear,
  onRetry,
  onOpen,
  onTab,
}: ListProps) {
  const page = Math.floor(offset / limit) + 1;
  const pageCount = Math.max(1, Math.ceil(total / limit));
  const hasFilters = Boolean(query.trim() || taskFilter || purpose || scopeKind);

  return (
    <main className="codelab-page codelab-bank" data-testid="codelab-history">
      <PageHeading title="编程练习记录" />
      <div className="codelab-top-row">
        <nav className="codelab-tabs" aria-label="编程练习页面">
          <button type="button" onClick={() => onTab("bank")}>全部题目</button>
          <button type="button" onClick={() => onTab("favorites")}>我的收藏</button>
          <button type="button" aria-current="page" onClick={() => onTab("history")}>练习记录</button>
        </nav>
        <div className="codelab-list-heading">
          <span className="codelab-count-pill" aria-live="polite">共 {total} 条记录</span>
          <button type="button" className={`secondary codelab-clear-btn${hasFilters ? " is-active" : ""}`} onClick={onClear} disabled={loading}>清除筛选</button>
        </div>
      </div>

      <section className="codelab-filters" aria-label="筛选练习记录">
        <form className="codelab-search" onSubmit={(event) => { event.preventDefault(); onSearch(); }}>
          <SearchField
            label="搜索题目或编号"
            placeholder="输入题目名称或编号"
            value={query}
            onChange={onQueryChange}
            onClear={() => { onQueryChange(""); onClear(); }}
            maxLength={120}
            submit
            disabled={loading}
          />
        </form>
        <div className="codelab-filter-grid codelab-filter-grid--history">
          <label><span className="sr-only">操作类型</span>
            <select aria-label="筛选操作类型" value={purpose} onChange={(event) => onPurpose(event.target.value)}>
              <option value="">全部操作</option><option value="EXAMPLE">运行示例</option><option value="GRADE">正式判题</option>
            </select>
          </label>
          <label><span className="sr-only">来源</span>
            <select aria-label="筛选练习来源" value={scopeKind} onChange={(event) => onScopeKind(event.target.value)}>
              <option value="">全部来源</option><option value="STANDALONE">独立题库</option><option value="CHAPTER">章节课程</option><option value="LESSON">课堂练习</option><option value="QUIZ">专项练习</option>
            </select>
          </label>
        </div>
        {taskFilter ? <p className="codelab-muted codelab-task-filter-note">当前只显示题目 <code>{taskFilter}</code> 的记录。</p> : null}
      </section>

      {actionError ? <p className="codelab-error" role="alert">{actionError}</p> : null}
      {loading ? <StatePanel tone="loading" title="正在读取练习记录" /> : null}
      {error ? <StatePanel tone="error" title="练习记录暂时无法读取" description={error} action={<button type="button" className="secondary" onClick={onRetry}>重试</button>} /> : null}
      {!loading && !error && items.length === 0 ? <StatePanel tone="empty" title="还没有匹配的练习记录" description="运行示例或提交一次判题后，记录会显示在这里。" action={<button type="button" className="secondary" onClick={onClear}>清除筛选</button>} /> : null}
      {!loading && !error && items.length > 0 ? (
        <div className="codelab-history-list">
          {items.map((item) => (
            <article className="codelab-history-row" key={item.id}>
              <div className="codelab-history-copy">
                <div className="codelab-history-badges">
                  <span className="codelab-purpose-pill" data-purpose={item.purpose}>{item.purpose === "EXAMPLE" ? "运行示例" : "正式判题"}</span>
                  <span className="codelab-tag-pill">{item.source_label}</span>
                </div>
                <h3>{item.title}</h3>
                <p>{dateLabel(item.created_at)} · <code>{item.task_id}</code> · r{item.task_revision}</p>
              </div>
              <div className="codelab-history-result">
                <span className="codelab-run-pill" data-status={item.purpose === "GRADE" ? item.correctness_status : item.status}>{statusLabel(item.status)}</span>
                {item.purpose === "GRADE" ? <strong>{item.deterministic_score == null ? statusLabel(item.correctness_status) : `${formatScore(item.deterministic_score)} / ${item.score_scale}`}</strong> : <small>未进行正式判分</small>}
                {item.feedback_source ? <small>含 AI 建议</small> : null}
              </div>
              <button type="button" className="secondary" onClick={() => onOpen(item.id)}>查看代码与结果</button>
            </article>
          ))}
        </div>
      ) : null}
      {!loading && !error && total > limit ? <nav className="codelab-pagination" aria-label="历史记录分页"><button type="button" className="secondary" onClick={() => onPage(page - 1)} disabled={page <= 1}>上一页</button><span className="codelab-page-indicator">第 {page} / {pageCount} 页</span><button type="button" className="secondary" onClick={() => onPage(page + 1)} disabled={page >= pageCount}>下一页</button></nav> : null}
    </main>
  );
}

export function CodeLabHistoryDetail({
  detail,
  loading,
  error,
  onBack,
  onPrevious,
  onContinue,
  onRestore,
}: {
  detail: CodeRunDetail | null;
  loading: boolean;
  error: string;
  onBack: () => void;
  onPrevious: () => void;
  onContinue: () => void;
  onRestore: () => void;
}) {
  const run = detail?.run;
  const grade = run?.result?.grading;
  const scale = runScoreScale(run);
  const scoreValue = grade?.total_score ?? run?.deterministic_score ?? null;
  const verdictLabel = run
    ? ({ PASSED: "通过", PARTIAL: "部分通过", FAILED: "未通过", NOT_VERIFIED: "未形成判分" } as Record<string, string>)[run.correctness_status] ?? run.correctness_status
    : "";
  return (
    <main className="codelab-page codelab-history-detail" data-testid="codelab-history-detail">
      <header className="codelab-page-header">
        <div>
          <CodeLabBackButton onClick={onPrevious} />
          <p className="eyebrow">只读历史快照</p>
          <h1>{detail?.task_snapshot.title ?? "练习记录"}</h1>
          <p className="codelab-muted">{detail?.source.label ?? "加载当次题目、代码和判定"}</p>
        </div>
        <div className="codelab-header-actions">
          <button type="button" className="secondary" onClick={onBack}>返回记录</button>
          <button type="button" className="secondary" onClick={onContinue} disabled={!detail}>继续练习</button>
          <button type="button" onClick={onRestore} disabled={!detail}>用这份代码继续</button>
        </div>
      </header>
      {loading ? <StatePanel tone="loading" title="正在读取历史快照" /> : null}
      {error ? <StatePanel tone="error" title="历史记录无法读取" description={error} action={<button type="button" className="secondary" onClick={onBack}>返回记录</button>} /> : null}
      {run && detail ? (
        <div className="codelab-history-detail-grid">
          <section className="codelab-panel">
            <h2>题目 · r{detail.task_snapshot.revision}</h2>
            <p className="codelab-problem-description">{detail.task_snapshot.description}</p>
            <p>函数入口：<code>{detail.task_snapshot.entrypoint}</code></p>
            <p className="codelab-muted">{detail.source.scope_kind} · {new Date(run.created_at).toLocaleString()}</p>
            <button type="button" className="secondary" onClick={() => void navigator.clipboard?.writeText(run.code)}>复制这次代码</button>
          </section>
          <section className="codelab-panel">
            <div className="codelab-panel-heading"><p className="eyebrow">当次代码</p><span className="codelab-tag-pill">快照 {run.code_hash.slice(0, 12)}</span></div>
            <CodeEditor value={run.code} onChange={() => undefined} readOnly ariaLabel={`${detail.task_snapshot.title} 的只读历史代码`} />
          </section>
          <section className="codelab-panel codelab-history-result-panel">
            <div className="codelab-panel-heading">
              <span className="codelab-purpose-pill" data-purpose={run.purpose}>{run.purpose === "EXAMPLE" ? "公开示例运行" : "正式判题"}</span>
              <span className="codelab-run-pill" data-status={run.purpose === "GRADE" ? run.correctness_status : run.status}>{statusLabel(run.status)}</span>
            </div>
            <h2>{statusLabel(run.status)}</h2>
            {run.purpose === "GRADE" ? (
              <div className="codelab-verdict-banner" data-verdict={run.correctness_status}>
                <strong>综合判定：{verdictLabel}</strong> · 总分 {scoreValue == null ? "未形成分数" : `${formatScore(scoreValue)} / ${scale}`}
                {grade?.execution_score != null ? (
                  <p className="codelab-score-breakdown">
                    沙箱实测 {formatScore(grade.execution_score)} / {formatScore(grade.execution_max_score ?? 60)}
                    {grade.ai_score != null ? ` + AI 过程分 ${formatScore(grade.ai_score)} / ${formatScore(grade.ai_max_score ?? 40)}` : ""}
                  </p>
                ) : null}
              </div>
            ) : <p className="codelab-muted">公开示例运行不会形成正式分数。</p>}
            {grade?.dimensions?.length ? (
              <ul className="codelab-dimensions">
                {grade.dimensions.map((dimension) => (
                  <li className="codelab-dimension-card" key={dimension.id} data-source={dimension.source}>
                    <div className="codelab-dimension-head">
                      <span className="codelab-dimension-title">
                        <strong>{dimension.name}</strong>
                        <span className="codelab-dimension-source">{dimension.source === "RUNNER" ? "沙箱" : "AI 过程"}</span>
                      </span>
                      <span className="codelab-dimension-score">
                        {formatScore(dimension.score)} / {formatScore(dimension.max_score)}
                      </span>
                    </div>
                    {dimension.detail ? <p className="codelab-dimension-detail">{dimension.detail}</p> : null}
                  </li>
                ))}
              </ul>
            ) : grade?.groups?.length ? (
              <ul className="codelab-grade-groups">{grade.groups.map((group, index) => <li key={`${String(group.id)}-${index}`}><span>{String(group.name ?? group.id)}</span><strong>{String(group.score ?? "—")} / {String(group.max_score ?? "—")}</strong></li>)}</ul>
            ) : null}
            {run.feedback?.summary ? <div className="codelab-feedback" data-feedback-source={run.feedback.source ?? undefined}><h3>AI 代码建议</h3><ReactMarkdown>{run.feedback.summary}</ReactMarkdown></div> : null}
            {run.result?.observations?.map((item, index) => <details className="codelab-schema-details" key={`${String(item.case_id)}-${index}`}><summary>测试结果 {index + 1}</summary><pre>{JSON.stringify(item, null, 2)}</pre></details>)}
          </section>
        </div>
      ) : null}
    </main>
  );
}
