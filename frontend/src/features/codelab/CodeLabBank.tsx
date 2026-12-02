import { PageHeading } from "../../app/layout/pageChrome";
import { StatePanel } from "../../shared/ui/state";
import { SearchField } from "../../shared/SearchField";
import type { CodeTask } from "./types";
import { formatScore } from "./types";

type Props = {
  stage: string | undefined;
  tab: "bank" | "favorites";
  tasks: CodeTask[];
  total: number;
  offset: number;
  limit: number;
  page: number;
  query: string;
  category: string;
  difficulty: string;
  progress: string;
  categories: string[];
  difficulties: string[];
  loading: boolean;
  error: string;
  favoritePending: string | null;
  actionError: string;
  onQueryChange: (value: string) => void;
  onSearch: () => void;
  onCategory: (value: string) => void;
  onDifficulty: (value: string) => void;
  onProgress: (value: string) => void;
  onPage: (page: number) => void;
  onClear: () => void;
  onRetry: () => void;
  onToggleFavorite: (task: CodeTask) => void;
  onOpenTask: (task: CodeTask) => void;
  onPrefetchTask?: () => void;
  onTab: (tab: "bank" | "favorites" | "history") => void;
};

const CATEGORY_LABELS: Record<string, string> = {
  PYTHON_BASICS: "Python 基础",
  DATA_PROCESSING: "数据处理",
  ALGORITHMS: "算法思维",
};

const DIFFICULTY_LABELS: Record<string, string> = {
  EASY: "入门",
  MEDIUM: "基础",
  HARD: "进阶",
};

const PROGRESS_LABELS: Record<string, string> = {
  NOT_STARTED: "未开始",
  IN_PROGRESS: "练习中",
  PASSED: "已通过",
};

export function CodeLabBank({
  stage,
  tab,
  tasks,
  total,
  offset,
  limit,
  page,
  query,
  category,
  difficulty,
  progress,
  categories,
  difficulties,
  loading,
  error,
  favoritePending,
  actionError,
  onQueryChange,
  onSearch,
  onCategory,
  onDifficulty,
  onProgress,
  onPage,
  onClear,
  onRetry,
  onToggleFavorite,
  onOpenTask,
  onPrefetchTask,
  onTab,
}: Props) {
  const pageCount = Math.max(1, Math.ceil(total / limit));
  const title = stage === "JUNIOR" ? "编程入门" : "编程实践";
  const hasFilters = Boolean(query.trim() || category || difficulty || progress);

  return (
    <main className="codelab-page codelab-bank" data-testid="codelab-page">
      <PageHeading title={title} />

      <div className="codelab-top-row">
        <nav className="codelab-tabs" aria-label="编程练习页面">
          <button type="button" aria-current={tab === "bank" ? "page" : undefined} onClick={() => onTab("bank")}>全部题目</button>
          <button type="button" aria-current={tab === "favorites" ? "page" : undefined} onClick={() => onTab("favorites")}>我的收藏</button>
          <button type="button" aria-current="false" onClick={() => onTab("history")}>练习记录</button>
        </nav>
        <div className="codelab-list-heading">
          <span className="codelab-count-pill" aria-live="polite">共 {total} 道题</span>
          <button type="button" className={`secondary codelab-clear-btn${hasFilters ? " is-active" : ""}`} onClick={onClear} disabled={loading}>清除筛选</button>
        </div>
      </div>

      <section className="codelab-filters" aria-label="筛选题目">
        <form className="codelab-search" onSubmit={(event) => { event.preventDefault(); onSearch(); }}>
          <SearchField
            label="搜索题目、编号或知识点"
            placeholder="搜索题目或知识点"
            value={query}
            onChange={onQueryChange}
            onClear={() => { onQueryChange(""); onClear(); }}
            maxLength={120}
            submit
            disabled={loading}
          />
        </form>
        <div className="codelab-filter-grid">
          <label><span className="sr-only">分类</span>
            <select aria-label="筛选分类" value={category} onChange={(event) => onCategory(event.target.value)}>
              <option value="">全部分类</option>
              {categories.map((value) => <option key={value} value={value}>{CATEGORY_LABELS[value] ?? value}</option>)}
            </select>
          </label>
          <label><span className="sr-only">难度</span>
            <select aria-label="筛选难度" value={difficulty} onChange={(event) => onDifficulty(event.target.value)}>
              <option value="">全部难度</option>
              {difficulties.map((value) => <option key={value} value={value}>{DIFFICULTY_LABELS[value] ?? value}</option>)}
            </select>
          </label>
          <label><span className="sr-only">完成状态</span>
            <select aria-label="筛选完成状态" value={progress} onChange={(event) => onProgress(event.target.value)}>
              <option value="">全部状态</option>
              {Object.entries(PROGRESS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </div>
      </section>

      {loading ? <StatePanel tone="loading" title="正在读取题库" description="正在读取当前学段的真实编程任务。" /> : null}
      {error ? <StatePanel tone="error" title="题库暂时无法读取" description={error} action={<button type="button" className="secondary" onClick={onRetry}>重试</button>} /> : null}
      {actionError ? <p className="codelab-error" role="alert">{actionError}</p> : null}
      {!loading && !error && tasks.length === 0 ? (
        <StatePanel
          tone="empty"
          title={tab === "favorites" ? "还没有收藏的题目" : "没有找到匹配题目"}
          description={tab === "favorites" ? "在题库中收藏题目后，可以从这里继续练习。" : "试试缩短关键词，或清除筛选条件。"}
          action={<button type="button" className="secondary" onClick={onClear}>清除筛选</button>}
        />
      ) : null}

      {!loading && !error && tasks.length > 0 ? (
        <div className="codelab-task-list" aria-label="编程题目">
          <div className="codelab-task-columns" aria-hidden="true">
            <span>收藏</span>
            <span>状态</span>
            <span>题目与知识点</span>
            <span>难度</span>
            <span>操作</span>
          </div>
          {tasks.map((task) => (
            <article className="codelab-task-row" key={`${task.task_id}:${task.revision}`} data-testid="codelab-task-row">
              <button
                type="button"
                className={`codelab-favorite${task.is_favorite ? " is-favorited" : ""}${favoritePending === task.task_id ? " is-pending" : ""}`}
                aria-label={task.is_favorite ? `取消收藏：${task.title}` : `收藏：${task.title}`}
                aria-pressed={task.is_favorite}
                disabled={favoritePending === task.task_id}
                onClick={() => onToggleFavorite(task)}
                title={task.is_favorite ? "取消收藏" : "收藏题目"}
              >
                <svg className="codelab-star-icon" width="18" height="18" viewBox="0 0 24 24" fill={task.is_favorite ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 3.2 14.72 8.71l6.08.88-4.4 4.29 1.04 6.06L12 17.08l-5.44 2.86 1.04-6.06-4.4-4.29 6.08-.88L12 3.2z" />
                </svg>
              </button>
              <div className="codelab-task-state">
                <span className="codelab-progress-pill" data-progress={task.progress.status}>{PROGRESS_LABELS[task.progress.status] ?? task.progress.status}</span>
                {task.progress.best_score !== null ? <small>最高 {formatScore(task.progress.best_score)} / {task.progress.best_score_scale ?? 100}</small> : null}
              </div>
              <div className="codelab-task-copy">
                <h3><button className="codelab-title-link" type="button" aria-label={task.title} onPointerEnter={onPrefetchTask} onFocus={onPrefetchTask} onClick={() => onOpenTask(task)}>
                  <span className="codelab-title-text">{task.title}</span>
                  <span className="codelab-task-meta">
                    <span className="codelab-category-pill">{CATEGORY_LABELS[task.catalog.category ?? ""] ?? "未分类"}</span>
                    {task.catalog.tags.slice(0, 3).map((tag) => <span className="codelab-tag-pill" key={tag} title={tag}>{tag}</span>)}
                    {task.is_test_fixture ? <span className="codelab-fixture-label">合成练习</span> : null}
                  </span>
                </button></h3>
              </div>
              <span className="codelab-difficulty" data-difficulty={task.catalog.difficulty ?? ""}>{DIFFICULTY_LABELS[task.catalog.difficulty ?? ""] ?? "未标注"}</span>
              <div className="codelab-task-actions">
                <button type="button" className={task.progress.status === "IN_PROGRESS" ? "codelab-action-continue" : undefined} onPointerEnter={onPrefetchTask} onFocus={onPrefetchTask} onClick={() => onOpenTask(task)}>
                  <span>{task.progress.status === "IN_PROGRESS" ? "继续练习" : "开始练习"}</span>
                  <svg className="codelab-action-arrow" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : null}

      {!loading && !error && total > limit ? (
        <nav className="codelab-pagination" aria-label="题库分页">
          <button type="button" className="secondary" onClick={() => onPage(page - 1)} disabled={page <= 1}>上一页</button>
          <span className="codelab-page-indicator">第 {page} / {pageCount} 页</span>
          <button type="button" className="secondary" onClick={() => onPage(page + 1)} disabled={page >= pageCount}>下一页</button>
          <span className="codelab-muted">显示 {offset + 1}–{Math.min(offset + tasks.length, total)} 条</span>
        </nav>
      ) : null}
    </main>
  );
}
