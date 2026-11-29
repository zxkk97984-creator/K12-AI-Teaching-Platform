import { useEffect, useState } from "react";

type Row = {
  run_id: string;
  session_id: string;
  operation: string;
  builder_mode: string;
  status: string;
  budget: { payload_tokens?: number; payload_bytes?: number };
  decision: { dropped_total?: number };
  usage: { model?: string; input_tokens?: number; output_tokens?: number } | null;
  created_at: string;
};

type Page = {
  items: Row[];
  coverage: { runs: number; traces: number; missing: number };
  latency: { samples: number; p50_ms: number | null; p95_ms: number | null };
  notice: string;
};

const MODE_LABELS: Record<string, string> = {
  off: "已关闭",
  shadow: "影子对照",
  on: "已启用",
};

const STATUS_LABELS: Record<string, string> = {
  BUILT: "已构建",
  COMPLETED: "已完成",
  FAILED: "失败",
  CANCELLED: "已取消",
  STALE: "记录中断",
};

function isPage(body: unknown): body is Page {
  if (!body || typeof body !== "object") return false;
  const value = body as Partial<Page>;
  return (
    Array.isArray(value.items) &&
    typeof value.coverage?.runs === "number" &&
    typeof value.coverage?.traces === "number" &&
    typeof value.coverage?.missing === "number" &&
    typeof value.latency?.p50_ms !== "undefined" &&
    typeof value.latency?.p95_ms !== "undefined"
  );
}

function countText(value: unknown): string {
  return typeof value === "number" && Number.isFinite(value) ? String(value) : "—";
}

function shortId(value: unknown): string {
  return typeof value === "string" && value ? value.slice(0, 8) : "—";
}

function formatTime(value: string): string {
  const moment = new Date(value);
  return Number.isNaN(moment.getTime())
    ? "—"
    : moment.toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" });
}

/**
 * Read-only administrator view of context traces. It shows counts and timings
 * only: the API has no student identity and no text to show.
 */
export function AdminContextTraces() {
  const [page, setPage] = useState<Page | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setPage(null);
    setError("");
    void (async () => {
      try {
        const response = await fetch("/api/v1/admin/ai/context-traces?limit=50", {
          credentials: "same-origin",
          headers: { Accept: "application/json" },
        });
        if (!response.ok) throw new Error("request failed");
        const body: unknown = await response.json();
        if (!cancelled && isPage(body)) setPage(body);
        else if (!cancelled) setError("上下文轨迹的返回格式与页面不一致。");
      } catch {
        if (!cancelled) setError("暂时无法读取上下文轨迹。");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  if (error) {
    return (
      <>
        <h2>上下文观测</h2>
        <p role="alert" className="admin-error">{error}</p>
        <button type="button" className="admin-button-quiet" onClick={() => setAttempt((value) => value + 1)}>
          重试读取
        </button>
      </>
    );
  }
  if (!page) {
    return (
      <>
        <h2>上下文观测</h2>
        <p role="status" className="admin-muted">正在读取上下文轨迹…</p>
      </>
    );
  }
  return (
    <>
      <div className="admin-section-heading">
        <div>
          <h2>上下文观测</h2>
          <p>{page.notice}</p>
        </div>
        <button type="button" className="admin-button-quiet" onClick={() => setAttempt((value) => value + 1)}>
          刷新
        </button>
      </div>
      <p className="admin-muted">
        请求 {page.coverage.runs} 次 · 轨迹 {page.coverage.traces} 条 · 缺失 {page.coverage.missing} 条 ·
        构建耗时 P50 {page.latency.p50_ms ?? "—"} ms / P95 {page.latency.p95_ms ?? "—"} ms（{page.latency.samples} 个样本）
      </p>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>时间</th>
              <th>会话</th>
              <th>操作</th>
              <th>模式</th>
              <th>估算 tokens</th>
              <th>实际输入 / 输出</th>
              <th>丢弃</th>
              <th>状态</th>
            </tr>
          </thead>
          <tbody>
            {page.items.map((row) => (
              <tr key={row.run_id}>
                <td title={row.run_id}>{formatTime(row.created_at)}</td>
                <td>{shortId(row.session_id)}</td>
                <td>{row.operation}</td>
                <td>{MODE_LABELS[row.builder_mode] ?? row.builder_mode}</td>
                <td>{countText(row.budget?.payload_tokens)}</td>
                <td>
                  {countText(row.usage?.input_tokens)} / {countText(row.usage?.output_tokens)}
                </td>
                <td>{countText(row.decision?.dropped_total)}</td>
                <td>{STATUS_LABELS[row.status] ?? row.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {page.items.length === 0 ? <p className="admin-muted">最近还没有上下文轨迹；新对话产生后会出现。</p> : null}
      <p className="admin-muted">会话仅显示短 ID，不展示学生身份或任何原文。</p>
    </>
  );
}
