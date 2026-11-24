import { libraryDetailHref, libraryReturn, libraryScope } from "../study/libraryNavigation";
import { PageHeading } from "../../app/layout/pageChrome";
import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { useLearningPageContext } from "../companion/useLearningPageContext";
import { openCompanion } from "../companion/openCompanion";
import { getPicturebookProgress, getStudentContent, savePicturebookProgress, type StudentContent } from "../study/api";
import { useAccount } from "../identity/AccountContext";
import { useNarration } from "../interactive/useNarration";
import { PinyinText } from "./PinyinText";
import "./picturebooks.css";

export function PicturebookPage() {
  const { storyId } = useParams();
  const account = useAccount();
  const stage = account?.profile?.stage;
  const [pinyinOverride, setPinyinOverride] = useState<boolean | null>(null);
  const showPinyin = pinyinOverride ?? stage === "PRIMARY_LOWER";
  const voice = useNarration(() => "");
  const stopNarration = voice.stop;
  const scope = libraryScope();
  const admin = account?.user.role === "admin";
  const [content, setContent] = useState<StudentContent | null>(null);
  const [contentError, setContentError] = useState("");
  const [page, setPage] = useState(0);
  useEffect(() => { stopNarration(); return stopNarration; }, [storyId, page, stopNarration]);
  useEffect(() => { setPinyinOverride(null); }, [account?.user.id, stage]);
  const [loading, setLoading] = useState(Boolean(storyId));
  const [saving, setSaving] = useState(false);
  const [progressError, setProgressError] = useState<string | null>(null);
  const pageHeading = useRef<HTMLHeadingElement>(null);
  const book = content?.picturebooks.find((item) => item.id === storyId);

  useLearningPageContext(book ? { page_type:"picturebook_reader", activity_type:"reading", content_kind:"PICTUREBOOK", content_id:book.id, content_version:book.version,
    section_index:page, visible_section:`${book.title} · ${book.pages[page]?.title ?? ""}`, selected_text:book.pages[page]?.text, knowledge_points:[book.topic] } : null);
  useEffect(() => {
    let active = true;
    setContent(null);
    setContentError("");
    void getStudentContent(undefined, scope).then((result) => {
      if (active && (scope || result.stage === stage)) setContent(result);
    }).catch((caught) => {
      if (active) setContentError(caught instanceof Error ? caught.message : "绘本书库暂时无法读取");
    });
    return () => { active = false; };
  }, [stage, scope, account?.user.id]);

  useEffect(() => {
    if (!book) return;
    if (admin) { setPage(0); setLoading(false); setProgressError(null); return; }
    let active = true;
    setPage(0);
    setLoading(true);
    setProgressError(null);
    void getPicturebookProgress(book.id).then((result) => {
      if (active) setPage(Math.min(Math.max(result.page_index, 0), book.pages.length - 1));
    }).catch(() => {
      if (active) setProgressError("上次阅读位置暂时无法读取，已从第一段开始。");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [book, admin]);

  const move = async (next: number) => {
    if (!book || saving) return;
    stopNarration();
    if (admin) { setPage(next); window.requestAnimationFrame(() => pageHeading.current?.focus()); return; }
    setSaving(true);
    setProgressError(null);
    try {
      const saved = await savePicturebookProgress(book.id, next);
      setPage(saved.page_index);
    } catch {
      setPage(next);
      setProgressError("已切换段落，但位置未保存。稍后可重新翻页保存；刷新后以账号记录为准。");
    } finally {
      setSaving(false);
      window.requestAnimationFrame(() => pageHeading.current?.focus());
    }
  };

  const ask = () => {
    if (!book) return;
    openCompanion({
      page_type: "picturebook_reader", activity_type: "reading",
      content_kind: "PICTUREBOOK", content_id: book.id, content_version: book.version,
      section_index: page,
      visible_section: `${book.title} · ${book.pages[page].title}`,
      selected_text: book.pages[page].text,
      knowledge_points: [book.topic], suggestedQuestion: book.question,
    });
  };

  if (contentError) return <main className="picturebook-page" role="alert"><h1>绘本暂时无法打开</h1><p>{contentError}</p><button type="button" onClick={() => window.location.reload()}>重新加载</button></main>;
  if (!content) return <main className="picturebook-page" role="status">正在读取绘本内容…</main>;
  if (!storyId) return <main className="picturebook-page picturebook-library" data-testid="picturebook-library">
    <PageHeading title="绘本书库"><a href={libraryReturn()}>← 返回教学资料</a></PageHeading>
    <div className="picturebook-grid">{content.picturebooks.map((item) => <article key={item.id} className="picturebook-card"><img src={item.image} alt={`${item.title}经典插图`} /><div><span>{item.topic} · 阅读示例</span><h2>{item.title}</h2><p>{item.subtitle}</p><a href={libraryDetailHref(`/picturebooks/${item.id}`)}>开始阅读 →</a></div></article>)}</div>
    {!content.picturebooks.length && <p>当前学段没有绘本；可以从教学资料打开课程和资料。</p>}
    <p className="picturebook-source">故事为示例改写；插图由 Milo Winter 为《The Æsop for Children》（1919）创作。</p>
  </main>;
  if (!book) return <main className="picturebook-page"><h1>绘本不存在或当前学段不可用</h1><a href="/picturebooks">返回绘本书库</a></main>;
  return <main className="picturebook-page" data-testid="picturebook-reader">
    <header className="picturebook-heading"><a href={scope ? libraryReturn() : "/picturebooks"}>← 返回{scope ? "教学资料" : "绘本书库"}</a><p className="eyebrow">阅读示例 · {book.topic}</p><h1>{book.title}</h1><p>{book.subtitle}</p></header>
    <div className="picturebook-reader">
      <figure><img src={book.image} alt={`${book.title}经典插图`} /><figcaption>插图：Milo Winter，《The Æsop for Children》（1919）</figcaption></figure>
      <article aria-label="故事正文">
        {loading ? <p role="status">正在读取上次的阅读位置…</p> : null}
        <div className="picturebook-reader-topline"><span className="picturebook-counter">第 {page + 1} 段 / 共 {book.pages.length} 段</span><span className="picturebook-reading-label">听一听 · 读一读</span></div>
        <div className="picturebook-tools" role="group" aria-label="阅读辅助">
          <button type="button" disabled={loading || saving || voice.status === "loading" || !voice.outputEnabled} onClick={() => {
            if (voice.status === "speaking") voice.pause();
            else if (voice.status === "paused") voice.resume();
            else void voice.play({ id: `picturebook-${book.id}-${page}`, scene_id: book.id, text: `${book.pages[page].title}。${book.pages[page].text}`, audio: null, trigger: "MANUAL" });
          }}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m11 5-5 4H3v6h3l5 4V5Zm4 3a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" /></svg>{voice.status === "loading" ? "准备语音…" : voice.status === "speaking" ? "暂停朗读" : voice.status === "paused" ? "重新朗读本段" : "朗读本段"}</button>
          {["loading", "speaking", "paused"].includes(voice.status) && <button type="button" className="secondary" onClick={stopNarration}>停止</button>}
          <button type="button" className="secondary picturebook-pinyin-toggle" aria-pressed={showPinyin} onClick={() => setPinyinOverride(!showPinyin)}><span aria-hidden="true">拼</span>{showPinyin ? "隐藏拼音" : "显示拼音"}</button>
        </div>
        <span className="picturebook-voice-notice" role="status">{!voice.outputEnabled ? <>语音输出已关闭，可前往<a href="/settings">学习设置</a>开启。</> : voice.notice || (voice.status === "error" ? "朗读未成功，请重试。" : voice.status === "unavailable" ? voice.voiceNotice : "")}</span>
        <h2 ref={pageHeading} tabIndex={-1}><PinyinText text={book.pages[page].title} enabled={showPinyin} /></h2>
        <p className="picturebook-story-text"><PinyinText text={book.pages[page].text} enabled={showPinyin} /></p>
        {progressError && <p className="picturebook-progress-error" role="alert">{progressError}</p>}
        <div className="picturebook-actions"><button type="button" className="secondary" disabled={loading || saving || page === 0} onClick={() => void move(page - 1)}>上一段</button><button type="button" disabled={loading || saving} onClick={() => page < book.pages.length - 1 ? void move(page + 1) : ask()}>{page < book.pages.length - 1 ? saving ? "正在保存…" : "下一段" : "读完了，问问老师"}</button></div>
        <button type="button" className="picturebook-ask" onClick={ask}>和老师聊这个故事</button>
      </article>
    </div>
  </main>;
}
