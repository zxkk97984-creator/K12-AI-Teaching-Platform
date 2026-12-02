import { useEffect, useId, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { useConversation } from "./ConversationProvider";
import { isTerminal, runStatusText } from "./controller";
import { MessageView, StreamingMessageView } from "./MessageView";
import { PracticeRequestCard, PracticeJobCard } from "./PracticeRequestCard";
import { QuizGenerationCard } from "./QuizGenerationCard";

import "./conversation.css";
import { navigate } from "../identity/session";
import { useAccount } from "../identity/AccountContext";
import { SearchField } from "../../shared/SearchField";
import { CompanionHeadAvatar, useCompanionName } from "../companion/CompanionAvatar";
import { SessionActions } from "./SessionActions";
import { ConversationComposer } from "./ConversationComposer";
import { useReplyAutoNarration } from "../voice/useReplyAutoNarration";

const FAILURE_TEXT: Record<string, string> = {
  AI_TARGET_UNAVAILABLE: "这位教师的配置已变化，请新建对话或联系管理员。",
  CONFIG: "老师服务暂时不可用，请稍后再试。",
  UNSUPPORTED_OPERATION: "这类问题暂时无法处理，请换个问题试试。",
  VALIDATION: "回复格式未通过检查，请重新提问。",
  AUTH: "老师服务暂时不可用，请稍后再试。",
  RATE: "提问太频繁了，请稍后再试。",
  SERVER: "老师服务暂时出错，请稍后再试。",
  TIMEOUT: "回复超时，请重新提问。",
  CANCEL: "这次回复已取消。",
  OUTPUT_LIMIT: "回复内容过长，请把问题问得更具体一些。",
  UNKNOWN: "老师服务暂时出错，请稍后再试。",
  INSUFFICIENT_EVIDENCE: "暂时没有足够依据回答，请换个问法试试。",
  RESPONSE_SCHEMA_MISMATCH: "回复格式未通过检查，请重新提问。",
  MESSAGE_TOO_LONG: "回复内容过长，请把问题问得更具体一些。",
  MESSAGE_UNSAFE_CHARACTERS: "回复未通过内容检查，请重新提问。",
  MESSAGE_LEAKS_INTERNALS: "回复未通过内容检查，请重新提问。",
  SOURCE_NOT_ALLOWED: "回复的资料依据未通过检查，请重新提问。",
  EVIDENCE_NOT_ALLOWED: "回复的资料依据未通过检查，请重新提问。",
  ACTION_NOT_ALLOWED: "回复包含当前不可用的学习内容，请重新提问。",
  RESOURCE_NOT_ALLOWED: "回复包含当前不可用的学习内容，请重新提问。",
  SAVE_FAILED: "回复未能保存，请稍后再试。",
};

function failureText(category: string | null): string {
  return (category && FAILURE_TEXT[category]) || "这次回复未能完成，请稍后再试。";
}

const WELCOME_PROMPTS = [
  { title: "认识 AI", description: "用生活例子讲清概念", value: "请用一个贴近生活的例子，解释什么是人工智能。", path: "M9 18h6m-5 3h4M8 15a6 6 0 1 1 8 0l-1 3H9z" },
  { title: "读懂代码", description: "把一段代码拆开看懂", value: "我想理解 Python 的 if 条件语句，可以举个例子吗？", path: "m8 7-5 5 5 5m8-10 5 5-5 5m-3-12-2 14" },
  { title: "梳理思路", description: "找到卡住的那一步", value: "我正在学习输入、条件和输出，应该怎么整理思路？", path: "M5 6h14M5 12h10M5 18h6" },
];
const YOUNG_PROMPTS = [
  { title: "聊聊故事", description: "说说故事里的小发现", value: "我刚读完一个故事，请问我记住了什么，再帮我想想故事里的问题。", path: "M5 6h14v14H5zM8 9h8M8 13h6" },
  { title: "看懂图形", description: "从身边的东西找图形", value: "请用身边的东西，帮我认识圆形、三角形和正方形。", path: "M4 18h16L12 5z" },
  { title: "一步一步想", description: "先给一点提示，自己试试", value: "我有一道题没想明白，请先问我卡在哪一步，再给我一个小提示。", path: "M5 6h14M5 12h10M5 18h6" },
];
const UPPER_PROMPTS = [
  { title: "比较分数", description: "用分数条理解大小", value: "请用分数条或生活中的例子，帮我理解分数大小。", path: "M4 7h16M4 12h16M4 17h16" },
  { title: "梳理知识点", description: "把知识分成清楚的步骤", value: "帮我把正在学的知识点分成几个清楚的步骤。", path: "M5 6h14M5 12h10M5 18h6" },
  { title: "给点提示", description: "留点空间，自己想一想", value: "我想自己完成练习，请先给我提示，不要直接说答案。", path: "M9 18h6m-5 3h4M8 15a6 6 0 1 1 8 0l-1 3H9z" },
];
const CHAPTER_PROMPTS = [
  { title: "梳理本章重点", description: "把知识点分成清楚的步骤", value: "请帮我把这一章的核心知识点分成几个清楚的步骤。", path: "M5 6h14M5 12h10M5 18h6" },
  { title: "生活例子讲懂", description: "用身边的现象理解关键概念", value: "请用一个贴近生活的例子，帮我理解这一章最关键的概念。", path: "M9 18h6m-5 3h4M8 15a6 6 0 1 1 8 0l-1 3H9z" },
  { title: "小测验热身", description: "先做一题看看掌握到哪一步", value: "请先给我出一道贴合这一章的入门思考题，不要直接给答案。", path: "m8 7-5 5 5 5m8-10 5 5-5 5m-3-12-2 14" },
];
const MINI_PROMPTS = [
  { title: "讲清概念", description: "用生活例子讲懂概念", value: "请用一个生活中的例子，帮我理解正在学习的概念。", path: "M9 18h6m-5 3h4M8 15a6 6 0 1 1 8 0l-1 3H9z" },
  { title: "读懂代码", description: "一步步拆开看懂代码", value: "我有一段看不懂的代码，请先问我具体代码，再帮我一步步解释。", path: "m8 7-5 5 5 5m8-10 5 5-5 5m-3-12-2 14" },
  { title: "梳理思路", description: "一起理清学习顺序", value: "请先问问我正在学习什么、哪里不太理解，再帮我梳理学习顺序。", path: "M8 6h13M8 12h10M8 18h7M3 6h.01M3 12h.01M3 18h.01" },
];

export function ConversationCompactOptions({ chapterId, onSelect, partnerSettings }: { chapterId?: string; onSelect?: () => void; partnerSettings?: ReactNode }) {
  const { controller, sessions, chapters, detail, run, selecting, sending } = useConversation();
  const [view, setView] = useState("history");
  const [query, setQuery] = useState("");
  const id = useId();
  const busy = sending || selecting || Boolean(run && !isTerminal(run));
  const availableChapters = chapterId ? chapters.filter((chapter) => chapter.chapter_id === chapterId) : chapters;
  const filtered = sessions.filter((session) => (session.title ?? session.chapter_title ?? "新对话").toLowerCase().includes(query.trim().toLowerCase()));
  const tabs = [{ id: "history", label: "对话记录" }, ...(availableChapters.length ? [{ id: "courses", label: "结合课程" }] : []), ...(partnerSettings ? [{ id: "partner", label: "学习伙伴" }] : [])];
  return <div className="conv-compact-options">
    <div className="conv-options-tabs" role="tablist" aria-label="对话选项">{tabs.map((tab) => <button key={tab.id} id={`${id}-${tab.id}`} type="button" role="tab" aria-selected={view === tab.id} aria-controls={`${id}-panel`} tabIndex={view === tab.id ? 0 : -1}
      onClick={() => setView(tab.id)} onKeyDown={(event) => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const index = tabs.findIndex((item) => item.id === view);
        const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
        setView(tabs[next].id);
        event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
      }}>{tab.label}</button>)}</div>
    <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${view}`}>
      {view === "history" ? <section className="conv-history" aria-label="对话记录">
        <div className="conv-history-heading"><SearchField label="搜索宠物对话记录" placeholder="搜索对话" value={query} onChange={setQuery} /><button type="button" className="secondary" data-testid="start-free-session" onClick={() => { void controller.start().then((sessionId) => { if (sessionId) onSelect?.(); }); }} disabled={busy}><span aria-hidden="true">＋</span>新对话</button></div>
        {filtered.length === 0 ? <p className="conv-muted" data-testid="history-empty">{query.trim() ? "没有找到这个对话。" : "还没有对话记录，先问一个问题吧。"}</p> :
          <ul>{filtered.map((session) => {
            const title = session.title ?? session.chapter_title ?? "新对话";
            return <li key={session.id} className={`conv-compact-history-row${detail?.id === session.id ? " is-active" : ""}`}><button type="button" disabled={selecting} aria-current={detail?.id === session.id ? "true" : undefined} title={`${title} · ${session.message_count} 条消息`}
              data-testid="history-item" onClick={() => { void controller.select(session.id); onSelect?.(); }}><span className="conv-compact-title">{title}</span></button><SessionActions sessionId={session.id} title={title} controller={controller} /></li>;
          })}</ul>}
      </section> : view === "courses" ? <section className="conv-mini-courses" aria-label="结合课程提问"><p className="conv-muted">选择一章，让老师结合课程回答。</p><ul>{availableChapters.map((chapter) => <li key={chapter.chapter_id}><button type="button" data-testid="start-session" title={chapter.title} onClick={() => { void controller.start(chapter.chapter_id).then((sessionId) => { if (sessionId) onSelect?.(); }); }} disabled={busy}><span className="conv-compact-title">{chapter.title}</span></button></li>)}</ul></section> : partnerSettings}
    </div>
  </div>;
}

export function ConversationContent({ chapterId, compact = false, showCompatibilityHistory = false, requestedSessionId, beforeSend, learningWorkspace = false }: { chapterId?: string; compact?: boolean; showCompatibilityHistory?: boolean; requestedSessionId?: string | null; beforeSend?: () => Promise<void>; learningWorkspace?: boolean }) {
  const stage = useAccount()?.profile?.stage;
  const companionName = useCompanionName();
  const replyVoice = useReplyAutoNarration();
  const welcomePrompts = stage === "PRIMARY_LOWER" ? YOUNG_PROMPTS : stage === "PRIMARY_UPPER" ? UPPER_PROMPTS : WELCOME_PROMPTS;
  const miniPrompts = stage === "PRIMARY_LOWER" ? YOUNG_PROMPTS : stage === "PRIMARY_UPPER" ? UPPER_PROMPTS : MINI_PROMPTS;
  const { controller, sessions, chapters, detail, draft, run, transport, error, loading, selecting, sending, quizRequest } = useConversation();
  const inputId = useId();
  const [preparingSend, setPreparingSend] = useState(false);
  const preparingRef = useRef(false);
  const [prepareError, setPrepareError] = useState("");
  const send = async () => {
    if (preparingRef.current) return;
    preparingRef.current = true; setPreparingSend(true); setPrepareError("");
    try { await beforeSend?.(); await controller.send(); }
    catch (caught) { setPrepareError(caught instanceof Error ? caught.message : "当前操作未保存，请重试。问题草稿已保留。"); }
    finally { preparingRef.current = false; setPreparingSend(false); }
  };
  const [draftNotice, setDraftNotice] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { void controller.initialize(); }, [controller]);
  const busy = preparingSend || sending || selecting || Boolean(run && !isTerminal(run));
  const availableChapters = chapterId ? chapters.filter((chapter) => chapter.chapter_id === chapterId) : chapters;
  const featuredChapter = availableChapters[0];
  const otherChapters = availableChapters.slice(1);
  const updateDraftFromVoice = (text: string) => {
    controller.setDraft(text);
    input.current?.focus();
  };
  const updateDraft = (value: string) => {
    setDraftNotice("");
    controller.setDraft(value);
  };
  const applySuggestion = (value: string) => {
    if (draft.trim()) {
      setDraftNotice("已保留当前草稿，请先发送或手动替换。");
      input.current?.focus();
      return;
    }
    setDraftNotice("");
    controller.setDraft(value);
    input.current?.focus();
  };
  // A deep link must load its session before the composer accepts text. The
  // controller clears drafts when switching sessions, so an early keystroke
  // would otherwise disappear as soon as the request resolves.
  const waitingForRequestedSession = Boolean(requestedSessionId && detail?.id !== requestedSessionId);

  if (compact) return <div className="conversation-content conversation-content--compact">
    {replyVoice.notice ? <p className="conv-voice-note conv-reply-voice-status" role="status">{replyVoice.notice}</p> : null}
    {prepareError ? <p className="conv-error" role="alert">{prepareError} 问题草稿已保留。</p> : null}
    {error ? <div className="conv-error" role="alert">{error}<button className="secondary" onClick={() => void controller.reconnect()}>重试</button></div> : null}
    {loading ? <p role="status" className="conv-mini-loading">正在读取对话…</p> : null}
    {detail ? <ConversationThread key={detail.id} compact learningWorkspace={learningWorkspace} detail={detail} run={run} transport={transport} draft={draft} inputId={inputId} inputRef={input} busy={busy} sending={sending}
      prompts={detail.chapter_id ? CHAPTER_PROMPTS : miniPrompts} draftNotice={draftNotice} onApplySuggestion={applySuggestion}
      onDraft={updateDraft} onVoice={updateDraftFromVoice} onSend={() => void send()} onCancel={() => void controller.cancel()} /> : <>
      <section className="conv-mini-welcome">{quizRequest ? <PracticeRequestCard /> : <><h2>今天想聊点什么？</h2><p>{stage === "PRIMARY_LOWER" ? "一个故事、一个发现，都可以。" : "一个知识点、一段思路，都可以。"}</p><div className="conv-mini-prompts od-stack" aria-label="快捷提问">{miniPrompts.map((prompt) => <button type="button" key={prompt.title} className="conv-mini-prompt od-row" onClick={() => applySuggestion(prompt.value)}><span className="conv-mini-prompt-icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={prompt.path} /></svg></span><span className="od-field od-fill"><strong>{prompt.title}</strong><span>{prompt.value}</span></span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg></button>)}</div>{draftNotice ? <p className="conv-draft-notice" role="status">{draftNotice}</p> : null}</>}</section>
      <ConversationComposer compact inputId={inputId} inputRef={input} draft={draft} busy={busy} sending={sending} onDraft={updateDraft} onVoice={updateDraftFromVoice} onSend={() => void send()} />
    </>}
  </div>;

  return <div className="conversation-content conversation-content--full" data-welcome={detail ? undefined : "true"}>
    {replyVoice.notice ? <p className="conv-voice-note conv-reply-voice-status" role="status">{replyVoice.notice}</p> : null}
    {error ? <div className="conv-error" role="alert" data-testid="conversation-error"><span>{error}</span>
      <button className="secondary" onClick={() => void (waitingForRequestedSession && requestedSessionId ? controller.select(requestedSessionId) : controller.reconnect())}>重新读取状态</button></div> : null}
    {loading ? <p role="status">正在加载…</p> : null}
    {showCompatibilityHistory ? <nav className="sr-only" aria-label="对话历史">
      {sessions.length === 0 ? <p data-testid="history-empty">还没有对话记录，先问一个问题吧。</p> : <ul>{sessions.map((session) => <li key={session.id}><button data-testid="history-item" type="button">{session.title ?? session.chapter_title ?? "新对话"} · {session.message_count} 条消息</button></li>)}</ul>}
    </nav> : null}
    <div className="conv-workspace">
      <section className="conv-main" aria-label="霜铃对话">

        {selecting && !waitingForRequestedSession ? <p role="status" className="conv-loading">正在读取对话…</p> : null}
        {waitingForRequestedSession ? <p role="status" className="conv-route-loading">{error ? "无法打开这段对话，请重试。" : "正在打开对话…"}</p> : detail ? <ConversationThread key={detail.id} detail={detail} run={run} transport={transport} draft={draft} inputId={inputId} inputRef={input} busy={busy} sending={sending}
          prompts={detail.chapter_id ? CHAPTER_PROMPTS : welcomePrompts} draftNotice={draftNotice} onApplySuggestion={applySuggestion}
          onDraft={updateDraft} onVoice={updateDraftFromVoice} onSend={() => void send()} onCancel={() => void controller.cancel()} /> :
          <>
            <div className="conv-welcome-scroll">
            <header className="conv-welcome conv-welcome--hero" data-pet-avoid>
              <div className="conv-starter-avatar" aria-hidden="true">
                <CompanionHeadAvatar size={64} />
              </div>
              <div className="conv-welcome-copy">
                <span className="conv-starter-pill">随身 AI 教师</span>
                <h2>今天想学点什么？</h2>
                <p>卡在什么地方？{companionName}陪你一起拆解思路。</p>
              </div>
            </header>
            <section className="conv-prompt-section" aria-label="推荐问题">
              <div className="conv-quick-prompts" role="group" aria-label="推荐问题">
                {welcomePrompts.map((prompt) => <button key={prompt.title} type="button" className="conv-prompt-card" onClick={() => applySuggestion(prompt.value)}>
                  <span className="conv-prompt-icon" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={prompt.path} /></svg></span>
                  <span className="conv-prompt-copy"><strong>{prompt.title}</strong><span>{prompt.description}</span></span>
                  <svg className="conv-prompt-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
                </button>)}
              </div>
              {draftNotice ? <p className="conv-draft-notice" role="status">{draftNotice}</p> : null}
            </section>
            {featuredChapter ? <section className="conv-course-start" aria-label="结合课程提问">
              <div className="conv-course-row od-row">
                <span className="conv-course-icon" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 6.5A7.5 7.5 0 0 0 4 5v14a7.5 7.5 0 0 1 8 1.5A7.5 7.5 0 0 1 20 19V5a7.5 7.5 0 0 0-8 1.5Zm0 0v14" /></svg></span>
                <div className="conv-course-copy od-field od-fill"><span>结合课程</span><strong title={featuredChapter.title}>{featuredChapter.title}</strong></div>
                <button type="button" className="secondary conv-course-start-button" data-testid="start-session" onClick={() => { void controller.start(featuredChapter.chapter_id).then((id) => id && navigate(`/conversations?session=${id}`)); }} disabled={busy}>提问 <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" /></svg></button>
              </div>
              {otherChapters.length > 0 ? <details className="conv-course-more"><summary>其他章节</summary><div className="conv-course-actions">{otherChapters.map((chapter) =>
                <button key={chapter.chapter_id} type="button" className="secondary" data-testid="start-session" onClick={() => { void controller.start(chapter.chapter_id).then((id) => id && navigate(`/conversations?session=${id}`)); }} disabled={busy}>{chapter.title}</button>)}</div></details> : null}
            </section> : null}
            </div>
            <PracticeRequestCard />
            <ConversationComposer inputId={inputId} inputRef={input} draft={draft} busy={busy} sending={sending} onDraft={updateDraft} onVoice={updateDraftFromVoice} onSend={() => void send()} />
          </>}
      </section>
    </div>
  </div>;
}

function ConversationThread({ detail, run, transport, draft, inputId, inputRef, busy, sending, prompts = [], draftNotice = "", onApplySuggestion, onDraft, onVoice, onSend, onCancel, learningWorkspace = false, compact = false }: {
  compact?: boolean;
  learningWorkspace?: boolean;
  detail: { teacher?: { name: string } | null; id: string; stage?: string; chapter_id?: string | null; chapter_title: string | null; title?: string | null; conversation_type?: string; type?: string; messages: Parameters<typeof MessageView>[0]["message"][] };
  run: ReturnType<typeof useConversation>["run"];
  transport: ReturnType<typeof useConversation>["transport"];
  draft: string;
  inputId: string;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  busy: boolean;
  sending: boolean;
  prompts?: ReadonlyArray<{ title: string; description: string; value: string; path: string }>;
  draftNotice?: string;
  onApplySuggestion?: (value: string) => void;
  onDraft: (value: string) => void;
  onVoice: (value: string) => void;
  onSend: () => void;
  onCancel: () => void;
}) {
  const companionName = useCompanionName();
  const { controller,quizJobs,reference,quizRequest } = useConversation();
  const messagesRef = useRef<HTMLOListElement>(null);
  const [showLatest, setShowLatest] = useState(false);
  const followBottom = useRef(true);
  const previousScrollSignature = useRef("");
  // Practice/quiz routes enforce answer isolation and show only a single-line
  // status until final validation; all other teaching conversations stream live.
  const practiceRoute = window.location.pathname.startsWith("/practice");
  const activeHere = Boolean(run && run.session_id === detail.id && !isTerminal(run));
  const streamedDraft = practiceRoute ? null : (run?.draft_markdown ?? null);
  const fallbackProgress = practiceRoute
    ? "正在结合练习内容核对并整理回答…"
    : null;
  const finalCardPending = Boolean(
    run?.session_id === detail.id && run.status === "SUCCEEDED" && run.card &&
    run.result_message_id && !detail.messages.some((message) => message.id === run.result_message_id),
  );
  const showRunStatus = run && run.status !== "SUCCEEDED";
  const questionByReply = useMemo(() => {
    const questions = new Map<string, string>();
    let lastQuestion = "";
    for (const message of detail.messages) {
      if (message.role === "USER") lastQuestion = message.content_markdown;
      else if (lastQuestion) questions.set(message.id, lastQuestion);
    }
    return questions;
  }, [detail.messages]);
  // A failed or interrupted run has already stored its question. Match its run id
  // so another tab's later question cannot be mistaken for this run's input.
  const lastMessage = detail.messages.at(-1);
  const failedQuestion = (run?.status === "FAILED" || run?.status === "STALE") && run.session_id === detail.id &&
    lastMessage?.role === "USER" && lastMessage.run_id === run.id ? lastMessage.content_markdown : null;
  const questionInDraft = Boolean(failedQuestion && draft.trim() === failedQuestion.trim());
  useEffect(() => {
    const messages = messagesRef.current;
    const signature = `${detail.messages.length}:${run?.status ?? ""}:${run?.draft_markdown ?? ""}:${run?.progress_label ?? ""}`;
    const unchanged = previousScrollSignature.current === signature;
    previousScrollSignature.current = signature;
    // Job polling must preserve the question/feedback position managed by
    // its inline card; new conversation messages still follow the bottom.
    if (unchanged && !quizRequest && messages?.querySelector(".inline-quiz .quiz-card")) return;
    if (messages && (followBottom.current || quizRequest)) {
      messages.scrollTop = messages.scrollHeight;
      if (learningWorkspace && run?.status === "SUCCEEDED") {
        const latest = messages.querySelector<HTMLElement>('.conv-message-assistant:last-child');
        if (latest) messages.scrollTop += latest.getBoundingClientRect().top - messages.getBoundingClientRect().top;
      }
    }
  }, [detail.messages.length, learningWorkspace, run?.draft_markdown, run?.progress_label, run?.status, quizRequest, quizJobs]);
  return <div className="conv-thread">{reference && <p className="conv-current-reference">当前参考：{reference}</p>}<div className="conv-messages-viewport"><ol ref={messagesRef} className="conv-messages" aria-live="polite" aria-label="对话消息" tabIndex={0} onScroll={(event) => {
    const element = event.currentTarget;
    followBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80;
    if (!learningWorkspace) setShowLatest(!followBottom.current);
  }}>
    {detail.messages.length === 0 ? <li className={`conv-thread-starter${compact ? " conv-thread-starter--compact" : ""}`}>
      <div className="conv-starter-hero">
        <div className="conv-starter-avatar" aria-hidden="true">
          <CompanionHeadAvatar size={compact ? 48 : 64} />
        </div>
        <div className="conv-starter-badges">
          <span className="conv-starter-pill">{detail.chapter_id ? "课程伴学" : "新的对话"}</span>
          {detail.teacher ? <span className="conv-starter-teacher">{detail.teacher.name}</span> : null}
        </div>
        <h2>{detail.chapter_id && detail.chapter_title ? `一起读懂「${detail.chapter_title}」` : "今天想弄懂什么？"}</h2>
        <p>{detail.chapter_id ? `${companionName}会参考这章课程内容，陪你一步步想明白。` : `从一个问题开始，${companionName}会和你一起拆解思路。`}</p>
      </div>
      {prompts.length > 0 && onApplySuggestion ? (
        <div className="conv-starter-prompts" role="group" aria-label="快捷起手提问">
          {prompts.map((prompt, index) => (
            <button key={prompt.title} type="button" className="conv-prompt-card conv-starter-card" data-tone={index} onClick={() => onApplySuggestion(prompt.value)}>
              <span className="conv-prompt-icon" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={prompt.path} /></svg></span>
              <span className="conv-prompt-copy"><strong>{prompt.title}</strong><span>{prompt.description}</span></span>
              <svg className="conv-prompt-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
            </button>
          ))}
        </div>
      ) : null}
      {draftNotice ? <p className="conv-draft-notice" role="status">{draftNotice}</p> : null}
      {!compact ? (
        <div className="conv-starter-tips" aria-hidden="true">
          <span>可粘贴题目或代码</span>
          <span>·</span>
          <span>支持语音提问与朗读</span>
          <span>·</span>
          <span>讲解后可一键生成小练习</span>
        </div>
      ) : null}
    </li> : null}
    {detail.messages.map((message) => {
      const previousQuestion = questionByReply.get(message.id);
      const job = quizJobs.find((item) => item.source_message_id === message.id);
      const extra = message.role === "ASSISTANT" && message.card ? <QuizGenerationCard
        conversationId={detail.id} messageId={message.id} sourceStage={detail.stage}
        suggestedTopic={(detail.chapter_title || previousQuestion || message.content_markdown).slice(0, 160)}
        job={job} onJob={() => void controller.refreshQuizJobs()}
      /> : null;
      return <MessageView key={message.id} message={message} extra={message.role === "USER" && job ? <PracticeJobCard job={job} /> : extra} onRetryLookup={!busy && previousQuestion ? () => {
        onDraft(previousQuestion);
        inputRef.current?.focus();
      } : undefined} />;
    })}
    {activeHere ? (
      <StreamingMessageView
        text={streamedDraft}
        status={run?.status}
        progressLabel={run?.progress_label ?? fallbackProgress}
      />
    ) : null}
    {finalCardPending && run?.card && run.result_message_id ? <MessageView message={{
      id: run.result_message_id,
      source_label:run.source_label,
      role: "ASSISTANT",
      content_markdown: run.card.message_markdown,
      card: run.card,
      created_at: run.completed_at ?? run.created_at,
    }} /> : null}
    {quizRequest ? <li className="conv-message-assistant"><PracticeRequestCard /></li> : null}</ol>
    {showLatest ? <button type="button" className="secondary conv-jump-latest" onClick={() => {
      const target = messagesRef.current;
      if (!target) return;
      followBottom.current = true;
      target.scrollTop = target.scrollHeight;
      setShowLatest(false);
      target.focus({ preventScroll: true });
    }}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14m-6-6 6 6 6-6" /></svg>回到最新消息</button> : null}
    </div>
    {showRunStatus ? <div className="conv-run" role="status" data-testid="run-status"><span>{run.status === "FAILED" ? failureText(run.error_category) : runStatusText(run)}{run.session_id !== detail.id ? "（另一节课）" : ""}</span>
      {transport === "polling" && !isTerminal(run) ? <span className="conv-run-connection">连接不稳，继续读取中…</span> : null}
      {failedQuestion && !questionInDraft ? <button type="button" className="secondary" disabled={Boolean(draft.trim())} onClick={() => {
        onDraft(failedQuestion);
        inputRef.current?.focus();
      }}>放回输入框</button> : null}
      {failedQuestion && draft.trim() && !questionInDraft ? <span className="conv-run-connection">输入框中有草稿，清空后可恢复刚才的问题。</span> : null}
      {!isTerminal(run) ? <button className="secondary" data-testid="cancel-run" onClick={onCancel}>取消</button> : null}</div> : null}
    <ConversationComposer compact={compact} inputId={inputId} inputRef={inputRef} draft={draft} busy={busy} sending={sending} contextLabel={detail.chapter_id ? `当前参考：${detail.chapter_title}` : undefined} onDraft={onDraft} onVoice={onVoice} onSend={onSend} />
  </div>;
}
