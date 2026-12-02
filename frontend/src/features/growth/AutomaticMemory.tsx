import { useCallback, useEffect, useState } from "react";
import { MemoryDialog } from "./MemoryDialog";
import { useEditingRegistration } from "../../app/editing/EditingGuard";
import { useAccount } from "../identity/AccountContext";
import { invalidateCache, peekCached, setCached } from "../../shared/cache/readCache";
import {
  CATEGORY_LABELS,
  memoryRequest,
  type MemoryItem,
  type MemoryOverview,
} from "./memory-api";
import "./automatic-memory.css";

const BASE = "/api/v1/growth/personal-memory";
const STATUS: Record<string, string> = {
  QUEUED: "等待整理",
  RUNNING: "正在整理",
  SUCCEEDED: "已整理",
  RETRY_REQUIRED: "需要重试",
  CANCELLED: "已取消",
};

/** Lifecycle says whether a row may be used; credibility says how it was obtained. */
const LIFECYCLE: Record<string, string> = {
  ACTIVE: "使用中",
  CANDIDATE: "待确认",
  DISPUTED: "待复核",
  REMOVED: "已遗忘",
};

const CREDIBILITY: Record<string, string> = {
  CONFIRMED: "已确认",
  STATED: "学生明说",
  INFERRED: "系统推断",
  UNKNOWN: "来源未确认",
  BUSINESS: "学习记录",
};

const PROVENANCE_NOTE: Record<string, string> = {
  SOURCE_DELETED: "来源会话已删除，仅保留结论，可随时更正或遗忘。",
  UNKNOWN: "原始来源无法复核，仅供参考，不要当作已确认的事实。",
};

function lifecycleLabel(item: MemoryItem, expired: boolean): string {
  if (item.status === "REMOVED") return LIFECYCLE.REMOVED;
  if (expired) return "已过期 · 不用于辅导";
  return LIFECYCLE[item.status] ?? item.status;
}

function MemoryEntry({
  item,
  busy,
  onAction,
}: {
  item: MemoryItem;
  busy: boolean;
  onAction: (
    item: MemoryItem,
    action: string,
    statement?: string,
  ) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(item.statement);
  const [editRevision, setEditRevision] = useState(item.revision);
  const [versions, setVersions] = useState<
    { revision: number; action: string; statement: string }[] | null
  >(null);
  const [error, setError] = useState("");
  const expired = item.valid_until !== null && new Date(item.valid_until).getTime() <= Date.now();
  const statusTone = item.status === "REMOVED" ? "removed" : expired ? "expired" : item.status.toLowerCase();
  useEditingRegistration("automatic-memory:" + item.id, editing && text !== item.statement);
  return (
    <article className="memory-entry" data-status={statusTone}>
      <div className="memory-entry-header">
        <div className="memory-entry-meta">
          <span className="memory-pill memory-pill--category">{CATEGORY_LABELS[item.category] ?? item.category}</span>
          <span className="memory-pill memory-pill--status" data-tone={statusTone}>{lifecycleLabel(item, expired)}</span>
          <span className="memory-pill memory-pill--credibility" data-testid="memory-credibility">
            {CREDIBILITY[item.credibility] ?? item.credibility}
          </span>
        </div>
        {!editing ? (
          <div className="memory-actions memory-entry-actions">
            {item.status !== "REMOVED" ? (
              <>
                <button
                  type="button"
                  className="secondary memory-action-btn"
                  disabled={busy}
                  onClick={() => {
                    setText(item.statement);
                    setEditRevision(item.revision);
                    setEditing(true);
                  }}
                >
                  更正
                </button>
                <button
                  type="button"
                  className="secondary memory-action-btn memory-action-btn--danger"
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        "遗忘后，这条内容不再作为个人记忆使用，原始聊天仍会保留。确认遗忘？",
                      )
                    )
                      void onAction(item, "FORGET").catch(() => undefined);
                  }}
                >
                  遗忘
                </button>
                {item.status === "CANDIDATE" && (
                  <button
                    className="memory-action-btn"
                    disabled={busy}
                    onClick={() =>
                      void onAction(item, "CONFIRM").catch(() => undefined)
                    }
                  >
                    确认使用
                  </button>
                )}
                {item.manual && (
                  <button
                    className="secondary memory-action-btn"
                    disabled={busy}
                    onClick={() =>
                      void onAction(item, "ALLOW_AUTO").catch(() => undefined)
                    }
                  >
                    允许自动更新
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                className="secondary memory-action-btn"
                disabled={busy}
                onClick={() =>
                  void onAction(item, "RESTORE").catch(() => undefined)
                }
              >
                重新记住
              </button>
            )}
          </div>
        ) : null}
      </div>
      {editing ? (
        <form
          className="memory-edit-form"
          onSubmit={(e) => {
            e.preventDefault();
            void onAction({ ...item, revision: editRevision }, "EDIT", text)
              .then(() => setEditing(false))
              .catch(() => undefined);
          }}
        >
          <label>
            更正记忆
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              minLength={2}
              maxLength={400}
              required
            />
          </label>
          <div className="memory-actions">
            <button disabled={busy}>保存更正</button>
            <button
              type="button"
              className="secondary"
              onClick={() => setEditing(false)}
            >
              取消
            </button>
          </div>
        </form>
      ) : (
        <p className="memory-statement">{item.statement}</p>
      )}
      {item.status === "CANDIDATE" && !expired && <p className="growth-muted memory-entry-hint">待确认的内容不会用于辅导；更正或遗忘后的新表述也需要你确认。</p>}
      {item.credibility === "INFERRED" && (
        <p className="growth-muted memory-entry-hint">系统根据对话推测，可能不准确，请以你的更正为准。</p>
      )}
      {item.provenance !== "VERIFIED" && (
        <p className="growth-muted memory-entry-hint">{PROVENANCE_NOTE[item.provenance] ?? "来源信息不完整，仅供参考。"}</p>
      )}
      <div className="memory-entry-footer">
        <div className="memory-entry-dates">
          <small className="memory-updated">更新于 {new Date(item.updated_at).toLocaleDateString()}</small>
          {item.valid_until && (
            <small className="memory-updated">· 有效至 {new Date(item.valid_until).toLocaleDateString()}</small>
          )}
        </div>
        <details className="memory-sources-details">
          <summary>来源与版本 · {item.sources.length} 条依据</summary>
          <div className="memory-sources-body">
            {item.sources.length > 0 ? <ul>
              {item.sources.map((source) => (
                <li key={source.message_id}>
                  {source.deleted ? (
                    "原聊天已删除"
                  ) : (
                    <a href={"/conversations?session=" + source.session_id}>
                      查看来源对话
                    </a>
                  )}{" "}
                  · {new Date(source.observed_at).toLocaleString()}
                </li>
              ))}
            </ul> : <p className="growth-muted">暂无关联聊天依据。</p>}
            <button
              type="button"
              className="secondary memory-action-btn"
              onClick={() => {
                void memoryRequest<{
                  items: { revision: number; action: string; statement: string }[];
                }>(BASE + "/items/" + item.id + "/events")
                  .then((v) => setVersions(v.items))
                  .catch((e: Error) => setError(e.message));
              }}
            >
              查看版本记录
            </button>
            {error && <p role="alert">{error}</p>}
            {versions?.map((v) => (
              <p className="memory-version-row" key={v.revision}>
                v{v.revision} · {v.statement}
              </p>
            ))}
          </div>
        </details>
      </div>
    </article>
  );
}

export function AutomaticMemory({ settingsOpen = false, onSettingsClose = () => undefined }: { settingsOpen?: boolean; onSettingsClose?: () => void }) {
  const account = useAccount();
  const [panel, setPanel] = useState<"history" | "records" | null>(null);
  const [historyError, setHistoryError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [category, setCategory] = useState("");
  const [showRemoved, setShowRemoved] = useState(false);
  const [history, setHistory] = useState<
    { id: string; title: string; message_count: number }[] | null
  >(null);
  const [selected, setSelected] = useState<string[]>([]);
  const loadHistory = async () => {
    setHistory(null);
    setSelected([]);
    setHistoryError("");
    try {
      setHistory(await memoryRequest<{ id: string; title: string; message_count: number }[]>("/api/v1/conversations?limit=100&include_archived=true"));
    } catch (caught) {
      setHistoryError(caught instanceof Error ? caught.message : "历史聊天暂时无法读取");
    }
  };
  const endpoint =
    BASE +
    "?" +
    new URLSearchParams({
      q: query,
      ...(category ? { category } : {}),
      offset: String(offset),
    });
  const cacheKey = `growth:auto:${account?.user.id ?? "anon"}:${endpoint}`;
  const initialCached = peekCached<MemoryOverview>(cacheKey)?.data ?? null;
  const [loading, setLoading] = useState(() => !initialCached);
  const [data, setData] = useState<MemoryOverview | null>(() => initialCached);
  const refresh = useCallback(async () => {
    const fresh = await memoryRequest<MemoryOverview>(endpoint);
    setCached(cacheKey, fresh, { staleTimeMs: 20_000, maxAgeMs: 5 * 60_000 });
    setData(fresh);
    setLoadError("");
    setLoading(false);
  }, [endpoint, cacheKey]);
  useEffect(() => {
    let active = true;
    const cached = peekCached<MemoryOverview>(cacheKey);
    if (cached) {
      setData(cached.data);
      setLoading(false);
    } else {
      setLoading(true);
    }
    const load = async () => {
      try {
        const result = await memoryRequest<MemoryOverview>(endpoint);
        if (active) {
          setCached(cacheKey, result, { staleTimeMs: 20_000, maxAgeMs: 5 * 60_000 });
          setData(result);
          setLoadError("");
        }
      } catch (e) {
        if (active && !cached) setLoadError(e instanceof Error ? e.message : "记忆暂时不可用");
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [endpoint, cacheKey]);
  const hasPendingTasks = Boolean(
    data?.tasks.some((task) => task.status === "QUEUED" || task.status === "RUNNING"),
  );
  useEffect(() => {
    if (!hasPendingTasks) return;
    let active = true;
    const timer = window.setInterval(() => {
      if (!document.hidden && active) {
        void memoryRequest<MemoryOverview>(endpoint)
          .then((result) => {
            if (!active) return;
            setCached(cacheKey, result, { staleTimeMs: 20_000, maxAgeMs: 5 * 60_000 });
            setData(result);
            setLoadError("");
          })
          .catch(() => { /* transient polling errors leave current data intact */ });
      }
    }, 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [hasPendingTasks, endpoint, cacheKey]);
  const mutate = async (path: string, method: string, body: unknown) => {
    setBusy(true);
    setError("");
    try {
      await memoryRequest(path, method, body);
      invalidateCache("growth:");
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失败");
      throw e;
    } finally {
      setBusy(false);
    }
  };
  const onAction = async (
    item: MemoryItem,
    action: string,
    statement?: string,
  ) => {
    await mutate(BASE + "/items/" + item.id + "/events", "POST", {
      base_revision: item.revision,
      action,
      statement,
    });
    // The layer card above reads aggregate counts; keep it in step with edits.
    window.dispatchEvent(new Event("growth:memory-updated"));
    setMessage(action === "FORGET" ? "已遗忘，后续辅导不再使用这条记忆。" : action === "EDIT" ? "更正已保存，后续辅导使用当前内容。" : "记忆选择已保存。");
  };
  if (!data)
    return (
      <section className="automatic-memory growth-card">
        {settingsOpen && <MemoryDialog title="记忆设置" onClose={onSettingsClose}><p role={loadError ? "alert" : "status"}>{loadError || "正在读取记忆设置…"}</p></MemoryDialog>}
        {!loadError && <div className="memory-loading" aria-hidden="true"><span /><span /><span /></div>}
        <p role={loadError ? "alert" : "status"}>{loadError || "正在读取个人记忆…"}</p>
        {loadError && (
          <button
            onClick={() =>
              void refresh().catch((e: Error) => setLoadError(e.message))
            }
          >
            重新读取
          </button>
        )}
      </section>
    );
  const items = data.items.filter(
    (i) =>
      (showRemoved || i.status !== "REMOVED") &&
      (!category || i.category === category) &&
      i.statement.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
  );
  const compactEmpty = !query && !category && !showRemoved && data.items.length === 0 && !data.has_more && offset === 0 && !loading && !loadError;
  const pending = data.tasks.filter(
    (t) => t.status === "QUEUED" || t.status === "RUNNING",
  ).length;
  const allHistorySelected = history !== null && history.length > 0 && history.every(s => selected.includes(s.id));
  return (
    <section className="automatic-memory" aria-label="自动个人记忆">
      <div className="memory-status-bar">
        <div className="memory-status-text">
          <span data-enabled={data.settings.auto_enabled}>自动整理：{data.settings.auto_enabled ? "已开启" : "已关闭"}</span>
          <span data-enabled={data.settings.use_enabled}>用于 AI 辅导：{data.settings.use_enabled ? "已开启" : "已关闭"}</span>
          {pending > 0 && <span role="status">{pending} 段对话等待或正在整理</span>}
        </div>
        <div className="memory-actions">
          <button type="button" className="secondary" onClick={() => { setPanel("history"); void loadHistory(); }}>整理历史聊天</button>
          <button type="button" className="secondary" onClick={() => setPanel("records")}>整理记录</button>
        </div>
      </div>
      {settingsOpen && <MemoryDialog title="记忆设置" onClose={onSettingsClose}>
        <p className="growth-muted">两个开关独立生效。关闭自动整理不会删除已保存的内容。</p>
        <div className="memory-toggle-row">
          {(["auto_enabled", "use_enabled"] as const).map((key) => (
            <label key={key}>
              <input
                type="checkbox"
                role="switch"
                aria-label={key === "auto_enabled" ? "从聊天中自动整理" : "用于 AI 辅导"}
                checked={data.settings[key]}
                disabled={busy}
                onChange={(e) => {
                  const checked = e.target.checked;
                  const previous = data;
                  setData({
                    ...data,
                    settings: { ...data.settings, [key]: checked },
                  });
                  void mutate(BASE + "/settings", "PATCH", {
                    base_revision: data.settings.revision,
                    auto_enabled: data.settings.auto_enabled,
                    use_enabled: data.settings.use_enabled,
                    [key]: checked,
                  }).catch(() => setData(previous));
                }}
              />
              {key === "auto_enabled"
                ? "从聊天中自动整理"
                : "用于 AI 辅导"}
              <small aria-hidden="true">{data.settings[key] ? "已开启" : "已关闭"}</small>
            </label>
          ))}
        </div>
        <p className="growth-muted">用于 AI 辅导：允许 AI 教师参考个人记忆与已保存的个人文档。</p>
        {error && <p className="growth-error" role="alert">{error}</p>}
      </MemoryDialog>}
      {error && !settingsOpen && !panel && (
        <p className="growth-error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="growth-notice" role="status">
          {message}
        </p>
      )}
      <div className="memory-list-surface" data-compact-empty={compactEmpty && !filtersOpen}>
        <div className="memory-section-heading">
          <h2>记忆条目</h2>
          <span>{loading ? "读取中…" : `${items.length} 条${data.has_more ? " · 本页" : ""}`}</span>
        </div>
        {compactEmpty && <button type="button" className="secondary memory-mobile-filters" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((value) => !value)}>{filtersOpen ? "收起筛选" : "搜索与筛选"}</button>}
        <div className="memory-filters">
          <label>
            搜索记忆
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setOffset(0);
              }}
              placeholder="兴趣、计划、讲解偏好…"
            />
          </label>
          <label>
            分类
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setOffset(0);
              }}
            >
              <option value="">全部分类</option>
              {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="memory-removed-filter">
          <input
            type="checkbox"
            checked={showRemoved}
            onChange={(e) => setShowRemoved(e.target.checked)}
          />{" "}
          显示已遗忘的条目
        </label>
        {loading ? <div className="memory-loading" role="status" aria-label="正在读取记忆"><span /><span /><span /></div> : loadError ? <div className="memory-empty"><h3>暂时无法读取记忆</h3><p role="alert" className="growth-error">{loadError}</p><button className="secondary" onClick={() => void refresh().catch((e: Error) => setLoadError(e.message))}>重新读取</button></div> : items.length ? (
          items.map((item) => (
            <MemoryEntry
              key={item.id}
              item={item}
              busy={busy}
              onAction={onAction}
            />
          ))
        ) : (
          <div className="memory-empty">
            <h3>{query || category || showRemoved ? "没有找到匹配的记忆" : data.items.some((item) => item.status === "REMOVED") ? "暂时没有正在使用的记忆" : "还没有自动记忆"}</h3>
            <p className="growth-muted">{query || category || showRemoved ? "试试其他关键词或分类，也可以清除筛选。" : "和 AI 教师聊聊你的兴趣、目标或讲解偏好；开启自动整理后，明确的信息会出现在这里。"}</p>
            {query || category || showRemoved ? <button type="button" className="secondary" onClick={() => { setQuery(""); setCategory(""); setShowRemoved(false); setOffset(0); }}>清除筛选</button> : <a className="memory-chat-link" href="/conversations">去和 AI 教师聊聊</a>}
          </div>
        )}
      </div>
      {(offset > 0 || data.has_more) && <div className="memory-actions" aria-label="记忆分页">
        <button
          className="secondary"
          disabled={offset === 0 || busy}
          onClick={() => setOffset(Math.max(0, offset - 50))}
        >
          上一页
        </button>
        <span>
          第 {Math.floor(offset / 50) + 1} 页 · 共{" "}
          {data.total ?? data.items.length} 条
        </span>
        <button
          className="secondary"
          disabled={!data.has_more || busy}
          onClick={() => setOffset(offset + 50)}
        >
          下一页
        </button>
      </div>}
      {panel === "records" && <MemoryDialog title="整理记录" onClose={() => setPanel(null)}>          {data.tasks.length === 0 && <p>暂无记录。</p>}
          {data.tasks.map((task) => (
            <div key={task.id} className="memory-task">
              <span>
                {task.status === "QUEUED" && task.attempt > 0 ? "等待自动重试" : STATUS[task.status] ?? task.status}
                {task.reason && (
                  <small>
                    {" "}
                    ·{" "}
                    {task.reason === "MEMORY_AGENT_NOT_CONFIGURED"
                      ? "记忆助手尚未配置，请联系管理员"
                      : task.reason === "INTERRUPTED_UNCERTAIN" ? "上次整理中断，是否已受理尚不确定，请确认后重试"
                      : task.reason === "BACKFILL" ? "由你选择的历史聊天" : task.reason === "SOURCE_DELETED" ? "来源聊天已删除" : task.reason === "MEMORY_CONTEXT_CHANGED" ? "记忆或设置已更新" : "整理暂未完成，可稍后重试"}
                  </small>
                )}
              </span>
              <time dateTime={task.updated_at}>
                更新于 {new Date(task.updated_at).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", hour12: false })}
              </time>
              {["QUEUED", "RUNNING", "RETRY_REQUIRED"].includes(
                task.status,
              ) && (
                <div className="memory-actions">
                  {task.status === "RETRY_REQUIRED" && (
                    <button
                      disabled={busy}
                      className="secondary"
                      onClick={() =>
                        void mutate(
                          BASE + "/tasks/" + task.id + "/events",
                          "POST",
                          { action: "RETRY" },
                        ).catch(() => undefined)
                      }
                    >
                      重试
                    </button>
                  )}
                  <button
                    disabled={busy}
                    className="secondary"
                    onClick={() =>
                      void mutate(
                        BASE + "/tasks/" + task.id + "/events",
                        "POST",
                        { action: "CANCEL" },
                      ).catch(() => undefined)
                    }
                  >
                    取消整理
                  </button>
                </div>
              )}
            </div>
          ))}
        {error && <p className="growth-error" role="alert">{error}</p>}
      </MemoryDialog>}
      {panel === "history" && <MemoryDialog title="整理历史聊天" onClose={() => setPanel(null)}>
        <p className="growth-muted">
          只有你主动选择的历史聊天才会加入整理。已经处理过的内容会跳过。
        </p>
        {historyError && <><p role="alert" className="growth-error">{historyError}</p><button type="button" className="secondary" onClick={() => void loadHistory()}>重新读取历史聊天</button></>}
        {!history && !historyError && <p role="status">正在读取历史聊天…</p>}
        {!data.settings.auto_enabled && <p className="growth-muted">请先在记忆设置中开启自动整理，再选择聊天。</p>}
        {history && (
          <>
          {history.length > 0 && <div className="memory-section-heading">
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => setSelected(allHistorySelected ? [] : history.map(s => s.id))}
            >
              {allHistorySelected ? "取消全选" : "全选"}
            </button>
            <span role="status">已选 {selected.length} / {history.length} 条聊天</span>
          </div>}
          <div className="memory-history">
            {history.length === 0 && <p>还没有历史聊天。</p>}
            {history.map((s) => (
              <label key={s.id}>
                <input
                  type="checkbox"
                  checked={selected.includes(s.id)}
                  disabled={busy}
                  onChange={(e) =>
                    setSelected((prev) =>
                      e.target.checked
                        ? [...prev, s.id]
                        : prev.filter((id) => id !== s.id),
                    )
                  }
                />
                {s.title || "未命名对话"}{" "}
                <small>{s.message_count} 条消息</small>
              </label>
            ))}
          </div>
          <div className="memory-actions">
            <button
              type="button"
              disabled={busy || !selected.length || !data.settings.auto_enabled}
              onClick={() =>
                void mutate(BASE + "/backfill", "POST", {
                  session_ids: selected,
                })
                  .then(() => {
                    setMessage("所选聊天已加入整理队列");
                    setHistory(null);
                    setPanel(null);
                    setSelected([]);
                  })
                  .catch(() => undefined)
              }
            >
              开始整理所选聊天
            </button>
          </div>
          </>
        )}
        {error && <p className="growth-error" role="alert">{error}</p>}
      </MemoryDialog>}

    </section>
  );
}
