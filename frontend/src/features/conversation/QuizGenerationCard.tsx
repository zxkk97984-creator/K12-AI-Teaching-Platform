import { useRef, useState } from "react";
import { generateConversationQuiz, type ConversationQuizOptions, type StudentGenerationJob } from "../quiz/api";
import { PracticeCountOptions, PracticeJobCard } from "./PracticeRequestCard";
import { useAccount } from "../identity/AccountContext";
import { navigate } from "../identity/session";
import { useConversation } from "./ConversationProvider";
import { ModalDialog } from "../../shared/ui/ModalDialog";

type Props = { conversationId:string; messageId:string; suggestedTopic:string; job?:StudentGenerationJob;
  sourceStage?: string | null;
  options?:ConversationQuizOptions | null; onJob:(job:StudentGenerationJob) => void };

export function QuizGenerationCard({ conversationId,messageId,suggestedTopic,sourceStage,job,onJob }: Props) {
  const currentStage = useAccount()?.profile?.stage;
  const { controller } = useConversation();
  const stageChanged = Boolean(sourceStage && currentStage && sourceStage !== currentStage);
  const [open,setOpen] = useState(false);
  const [topic,setTopic] = useState(suggestedTopic.slice(0,160));
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const pending = useRef<{ signature:string; key:string } | null>(null);
  const submitting = useRef(false);
  const topicValid = topic.trim().length >= 2;
  const closeModal = () => {
    if (busy) return;
    setError("");
    setOpen(false);
  };
  const generate = async (count:number,difficulty:string) => {
    if (stageChanged || submitting.current) return;
    if (!topicValid) {
      setError("请至少输入 2 个字的练习知识点。");
      return;
    }
    const signature = JSON.stringify([topic.trim(),count,difficulty]);
    if (pending.current?.signature !== signature) pending.current = { signature,key:`quiz-${crypto.randomUUID()}` };
    submitting.current = true; setBusy(true); setError("");
    try {
      const result = await generateConversationQuiz({ conversationId,messageId,knowledgePoint:topic.trim(),
        idempotencyKey:pending.current.key,questionCount:count,difficulty });
      onJob(result.job); setOpen(false);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "请求未成功，请重试"); }
    finally { submitting.current = false; setBusy(false); }
  };
  const startCurrentStage = async () => {
    if (submitting.current) return;
    submitting.current = true; setBusy(true);
    try {
      const id = await controller.start();
      if (id && window.location.pathname.startsWith("/conversations")) navigate(`/conversations?session=${id}`);
    } finally { submitting.current = false; setBusy(false); }
  };
  if (job) return <PracticeJobCard job={job} />;
  if (stageChanged) return <section className="conv-quiz-entry" aria-label="从当前讲解生成练习">
    <p className="conv-quiz-note" role="status">这条对话的学段与当前学习档案不一致，请新建对话后再生成练习。</p>
    <button type="button" className="secondary conv-quiz-trigger" disabled={busy} onClick={() => void startCurrentStage()}>按当前学段新建对话</button>
  </section>;
  return <section className="conv-quiz-entry" aria-label="从当前讲解生成练习">
    <button type="button" className="secondary conv-quiz-trigger" onClick={() => setOpen(true)}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h5" /></svg>
      <span>生成小练习</span>
    </button>
    <ModalDialog
      open={open}
      title="生成小练习"
      subtitle="根据上方讲解出题；新知识点请先向老师提问。"
      size="sm"
      dismissible={!busy}
      className="conv-quiz-modal"
      onRequestClose={closeModal}
    >
      <div className="conv-quiz-modal-content">
        <label className="conv-quiz-topic-field">
          <span>练习知识点</span>
          <input
            autoFocus
            value={topic}
            maxLength={160}
            disabled={busy}
            placeholder="输入希望练习的知识点"
            onChange={event => {
              setTopic(event.target.value);
              if (error) setError("");
            }}
          />
        </label>
        <PracticeCountOptions
          busy={busy}
          onGenerate={(count,difficulty) => void generate(count,difficulty)}
          onCancel={closeModal}
        />
        {error && <p className="conv-quiz-error" role="alert">{error}</p>}
      </div>
    </ModalDialog>
  </section>;
}
