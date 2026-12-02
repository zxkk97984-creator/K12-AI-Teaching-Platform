import { ReplyNarrationControl } from "../voice/ReplyNarrationControl";
import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import type { CardDTO, MessageDTO, RunStatus } from "./types";
import { LookupCards } from "./LookupCards";
import { CompanionHeadAvatar, useCompanionName } from "../companion/CompanionAvatar";
function FixtureBadge() {
  return (
    <span className="conv-fixture" data-testid="fixture-badge">
      合成夹具（非真实 Knodo）
    </span>
  );
}

function CardView({ card, onRetryLookup }: { card: CardDTO; onRetryLookup?: () => void }) {
  const visibleSources = card.source_refs.filter((ref) => !ref.source_id.startsWith("lookup:"));
  return (
    <article className="conv-card" data-testid="assistant-card">
      <SafeMarkdown text={card.message_markdown} />
      <LookupCards cards={card.lookup_cards} onRetry={onRetryLookup} />
      {card.followup_question ? (
        <p className="conv-followup">下一步：{card.followup_question}</p>
      ) : null}
      {visibleSources.length > 0 ? (
        <ul className="conv-sources" aria-label="来源">
          {visibleSources.map((ref) => (
            <li key={`${ref.source_id}:${ref.locator}`}>
              {ref.source_id} · {ref.locator}
            </li>
          ))}
        </ul>
      ) : null}
      {card.warnings.length > 0 ? (
        <p className="conv-warnings">提示：{card.warnings.join("、")}</p>
      ) : null}
      {card.fixture ? <FixtureBadge /> : null}
      {card.fixture && card.action ? (
        <p className="conv-muted">合成夹具动作不可点击（避免假资源）。</p>
      ) : null}
    </article>
  );
}

const markdownPlugins = [remarkGfm,remarkMath];

const SafeMarkdown = memo(function SafeMarkdown({ text }: { text: string }) {
  return (
    <div className="conv-card-text">
      <ReactMarkdown remarkPlugins={markdownPlugins} rehypePlugins={[[rehypeKatex,{trust:false,strict:"ignore",throwOnError:false}]]} skipHtml components={{
        h1: ({ children }) => <h3>{children}</h3>,
        h2: ({ children }) => <h3>{children}</h3>,
        pre: ({ children }) => <pre className="conv-code-block">{children}</pre>,
        table: ({ children }) => <div className="conv-table-scroll"><table>{children}</table></div>,
        a: ({ href, children }) => href ? <a href={href} target={/^https?:/.test(href) ? "_blank" : undefined} rel="noopener noreferrer">{children}</a> : <span>{children}</span>,
        // AI replies must not load arbitrary remote images or execute raw HTML.
        img: ({ alt }) => <span>{alt}</span>,
      }}>{text}</ReactMarkdown>
    </div>
  );
});

export function MessageView({ message, extra, onRetryLookup }: { message: MessageDTO; extra?: ReactNode; onRetryLookup?: () => void }) {
  const companionName = useCompanionName();
  if (message.role === "USER") {
    return (
      <>
      <li className="conv-message conv-message-user" data-testid="user-message">
        <strong className="sr-only">你</strong>
        <p>{message.content_markdown}</p>
      </li>
      {extra ? <li className="conv-message conv-message-assistant">
        <div className="conv-assistant-author"><CompanionHeadAvatar /><strong>{companionName}</strong></div>
        {extra}
      </li> : null}
      </>
    );
  }
  const reply = message.card?.message_markdown ?? message.content_markdown;
  return (
    <li className="conv-message conv-message-assistant">
      <div className="conv-assistant-author"><CompanionHeadAvatar /><strong>{companionName}</strong></div>
      {message.source_label && <p className="conv-current-reference">本条参考：{message.source_label}</p>}
      {message.card ? (
        <CardView card={message.card} onRetryLookup={onRetryLookup} />
      ) : (
        <SafeMarkdown text={message.content_markdown} />
      )}
      {reply ? <ReplyActions messageId={message.id} text={reply} /> : null}
      {extra}
    </li>
  );
}

function ReplyActions({ messageId, text }: { messageId: string; text: string }) {
  const [copyState, setCopyState] = useState("");
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const copy = async () => {
    window.clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(text);
      setCopyState("已复制");
    } catch {
      setCopyState("复制失败");
    }
    timer.current = window.setTimeout(() => setCopyState(""), 1500);
  };
  return <div className="conv-message-actions">
    <button type="button" className="secondary conv-action-chip" onClick={() => void copy()} aria-label="复制回复">
      {copyState === "已复制"
        ? <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
        : <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>}
      <span>{copyState || "复制"}</span>
    </button>
    <span className="sr-only" role="status">{copyState}</span>
    <ReplyNarrationControl messageId={messageId} text={text} />
  </div>;
}

/** A provisional answer is never offered as a finished, copyable card. */
export function StreamingMessageView({
  text,
  status,
  progressLabel,
}: {
  text: string | null;
  status?: RunStatus | null;
  progressLabel?: string | null;
}) {
  const companionName = useCompanionName();
  const waitText =
    progressLabel || (status === "QUEUED" ? "正在排队等待老师…" : "正在思考你的问题…");
  return (
    <li
      className="conv-message conv-message-assistant conv-message-streaming"
      data-testid="streaming-message"
      aria-live="off"
    >
      <div className="conv-assistant-author">
        <CompanionHeadAvatar />
        <strong>{companionName}</strong>
        <span className="conv-streaming-label">
          {text ? <span className="conv-streaming-dot" aria-hidden="true" /> : null}
          <span>{text ? "正在回复" : "处理中"}</span>
        </span>
      </div>
      {text ? (
        <div className="conv-streaming-body">
          <SafeMarkdown text={text} />
          <span className="conv-streaming-cursor" aria-hidden="true" />
        </div>
      ) : (
        <p className="conv-streaming-wait" role="status" data-testid="streaming-status">
          <span className="conv-streaming-dot" aria-hidden="true" />
          <span>{waitText}</span>
        </p>
      )}
    </li>
  );
}
