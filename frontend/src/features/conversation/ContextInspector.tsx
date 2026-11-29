import { useEffect, useState } from "react";
import "./context-inspector.css";

export type ContextBudget = {
  char_limit?: number;
  chars?: number;
  student_input_est_tokens?: number;
  payload_bytes?: number;
  payload_tokens?: number;
};

export type ContextSection = {
  name: string;
  items: number;
  chars: number;
  est_tokens: number;
  truncated: boolean;
};

export type ContextDecision = {
  builder_mode?: string;
  history_mode?: string;
  retrieval_result_count?: number;
  memory_use_enabled?: boolean;
  dropped_total?: number;
};

export type ContextUsage = {
  model?: string;
  input_tokens?: number;
  output_tokens?: number;
};

export type ContextTrace = {
  run_id: string;
  builder_mode: string;
  status: string;
  budget: ContextBudget;
  sections: ContextSection[];
  decision: ContextDecision;
  usage: ContextUsage | null;
  created_at: string;
  notice: string;
};

const SECTION_LABELS: Record<string, string> = {
  current_input: "当前消息",
  task_state: "任务状态",
  server_facts: "服务端结果",
  recent_history: "最近对话",
  episodic_history: "历史检索",
  page_scene: "页面上下文",
  long_term_memory: "长期记忆",
  learning_evidence: "学习证据",
  knowledge: "教材知识",
};

const MODE_LABELS: Record<string, string> = {
  off: "已关闭",
  shadow: "影子对照",
  on: "已启用",
};

const HISTORY_LABELS: Record<string, string> = {
  OFF: "不注入",
  RECENT: "最近对话",
  REFERENTIAL: "按需检索",
  RECENT_AND_REFERENTIAL: "最近对话 + 检索",
};

function numberOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

type RunLike = { id: string; session_id: string; status: string };

/**
 * Pick the run whose trace can be shown. A queued/running run has no trace yet,
 * and another session's run must not appear here, so both fall back to the last
 * stored assistant turn of this session.
 */
export function selectInspectorRunId<R extends RunLike>(
  run: R | null | undefined,
  sessionId: string,
  messages: { role: string; run_id?: string | null }[],
  isTerminal: (run: R) => boolean,
): string | null {
  if (run && run.session_id === sessionId && isTerminal(run)) return run.id;
  return (
    [...messages]
      .reverse()
      .find((message) => message.role === "ASSISTANT" && message.run_id)?.run_id ?? null
  );
}

export function usageText(usage: ContextUsage | null): string {
  if (!usage) return "";
  const input = typeof usage.input_tokens === "number" ? usage.input_tokens : null;
  const output = typeof usage.output_tokens === "number" ? usage.output_tokens : null;
  if (input === null && output === null) return "";
  const model = typeof usage.model === "string" && usage.model ? ` · ${usage.model}` : "";
  return `实际用量：输入 ${input ?? "?"} / 输出 ${output ?? "?"} tokens${model}`;
}

export function decisionText(decision: ContextDecision): string {
  const mode = MODE_LABELS[decision.builder_mode ?? ""] ?? "未知";
  const history = HISTORY_LABELS[decision.history_mode ?? ""] ?? "不注入";
  const recalled = numberOr(decision.retrieval_result_count, 0);
  const memory = decision.memory_use_enabled === false ? "未启用" : "已启用";
  return `构建模式 ${mode} · 历史 ${history} · 召回 ${recalled} 条 · 记忆${memory}`;
}

/**
 * Statistics-only view of the context used for one run. The API never returns
 * student text, a prompt or a reply, so this panel cannot leak them either: only
 * whitelisted section names, counts, timings and the backend notice are rendered.
 */
export function ContextInspector({ runId }: { runId: string }) {
  const [trace, setTrace] = useState<ContextTrace | null>(null);

  useEffect(() => {
    let cancelled = false;
    setTrace(null);
    void (async () => {
      try {
        const response = await fetch(
          `/api/v1/agent-runs/${encodeURIComponent(runId)}/context`,
          { credentials: "same-origin", headers: { Accept: "application/json" } },
        );
        if (!response.ok) return;
        const body = (await response.json()) as ContextTrace;
        if (!cancelled && body && Array.isArray(body.sections)) setTrace(body);
      } catch {
        // The inspector is optional: a failure simply hides the panel.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [runId]);

  if (!trace) return null;
  const budget = trace.budget ?? {};
  const decision = trace.decision ?? {};
  const dropped = numberOr(decision.dropped_total, 0);
  const payloadTokens = numberOr(budget.payload_tokens, 0);
  const estimate = numberOr(budget.student_input_est_tokens, 0);
  const chars = numberOr(budget.chars, 0);
  const charLimit = numberOr(budget.char_limit, 0);
  const usage = usageText(trace.usage);

  return (
    <details className="conv-context" data-testid="context-inspector">
      <summary>
        本轮的上下文 · 估算 {payloadTokens || estimate} tokens{dropped ? ` · 丢弃 ${dropped} 段` : ""}
      </summary>
      <p className="conv-context-note">{trace.notice}</p>
      <p className="conv-context-decision">
        输入文本 {chars}/{charLimit} 字符 · 载荷 {numberOr(budget.payload_bytes, 0)} 字节 · 估算{" "}
        {payloadTokens} tokens
      </p>
      <ul className="conv-context-sections">
        {trace.sections.map((section) => (
          <li key={section.name}>
            <span>{SECTION_LABELS[section.name] ?? "其他分区"}</span>
            <span>
              {section.items} 条 · {section.chars} 字符 · {section.est_tokens} tokens
              {section.truncated ? " · 已截断" : ""}
            </span>
          </li>
        ))}
      </ul>
      <p className="conv-context-decision">{decisionText(decision)}</p>
      {usage ? <p className="conv-context-decision">{usage}</p> : null}
    </details>
  );
}
