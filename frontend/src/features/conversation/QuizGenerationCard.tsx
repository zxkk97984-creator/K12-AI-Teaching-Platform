import { useRef, useState } from "react";
import { generateConversationQuiz, type ConversationQuizOptions, type StudentGenerationJob } from "../quiz/api";
import { PracticeCountOptions, PracticeJobCard } from "./PracticeRequestCard";
import { useAccount } from "../identity/AccountContext";
import { navigate } from "../identity/session";
import { useConversation } from "./ConversationProvider";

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
  const generate = async (count:number,difficulty:string) => {
    if (stageChanged || submitting.current || topic.trim().length < 2) return;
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
    {!open ? <button type="button" className="secondary conv-quiz-trigger" onClick={() => setOpen(true)}>生成小练习</button> : <>
      <label>练习知识点<input value={topic} maxLength={160} disabled={busy} onChange={event => setTopic(event.target.value)} /></label>
      <p className="conv-quiz-note">根据上方讲解出题；新知识点请先向老师提问。</p>
      <PracticeCountOptions busy={busy} onGenerate={(count,difficulty) => void generate(count,difficulty)} onCancel={() => setOpen(false)} />
      {error && <p role="alert">{error}</p>}
    </>}
  </section>;
}
