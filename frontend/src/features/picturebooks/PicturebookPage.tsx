import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { PageHeading } from "../../app/layout/pageChrome";
import { peekCached, setCached } from "../../shared/cache/readCache";
import { BackLink } from "../../shared/ui/BackLink";
import { openCompanion } from "../companion/openCompanion";
import { useLearningPageContext } from "../companion/useLearningPageContext";
import { useAccount } from "../identity/AccountContext";
import { NarrationVoiceOptions } from "../interactive/NarrationVoiceOptions";
import { narrationVoiceStorageKey, useNarrationVoice } from "../interactive/useNarrationVoice";
import {
  getPicturebookProgress,
  getStudentContent,
  savePicturebookProgress,
  type StudentContent,
} from "../study/api";
import { libraryDetailHref, libraryReturn, libraryScope } from "../study/libraryNavigation";
import { acquireAudio, releaseAudio } from "../voice/audioOwnership";
import { PinyinText } from "./PinyinText";
import "./picturebooks.css";

const PLAYBACK_RATES = [0.8, 1, 1.2, 1.5] as const;

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "00:00";
  const rounded = Math.floor(seconds);
  const minutes = Math.floor(rounded / 60);
  const remainder = rounded % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}

export function PicturebookPage() {
  const { storyId } = useParams();
  const account = useAccount();
  const stage = account?.profile?.stage;
  const scope = libraryScope();
  const admin = account?.user.role === "admin";
  const contentCacheKey = `student-content:${account?.user.id ?? "anon"}:${stage ?? ""}:${scope ?? "learner"}`;
  const initialContent = peekCached<StudentContent>(contentCacheKey)?.data ?? null;
  const [content, setContent] = useState<StudentContent | null>(() => initialContent);
  const [contentError, setContentError] = useState("");
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(Boolean(storyId) && !admin);
  const [saving, setSaving] = useState(false);
  const [progressError, setProgressError] = useState<string | null>(null);
  const [showPinyin, setShowPinyin] = useState(false);
  const [autoContinue, setAutoContinue] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioLoading, setAudioLoading] = useState(false);
  const [audioError, setAudioError] = useState("");
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const pageHeading = useRef<HTMLHeadingElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const audioOwnerRef = useRef<symbol>(Symbol("picturebook-audio"));
  const autoPlayPendingRef = useRef(false);
  const autoAdvanceTimerRef = useRef<number | null>(null);

  const voiceSelectId = useId();
  const rateSelectId = useId();
  const scrubberId = useId();

  const { voiceId, selectVoice, rate, setRate } = useNarrationVoice(
    narrationVoiceStorageKey(account?.user.id),
  );

  const book = content?.picturebooks.find((item) => item.id === storyId);
  const safePage = book ? Math.min(Math.max(page, 0), Math.max(0, book.pages.length - 1)) : 0;
  const currentSpread = book?.pages[safePage];
  const voiceMap = currentSpread?.audio_voices;
  const hasMultipleVoices = Boolean(voiceMap?.stella && voiceMap?.tide);
  const activeAudioUrl = currentSpread
    ? (voiceMap?.[voiceId] ?? currentSpread.audio ?? null)
    : null;

  const clearAutoAdvanceTimer = useCallback(() => {
    if (autoAdvanceTimerRef.current !== null) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
  }, []);

  const stopAudio = useCallback(
    (resetPosition = true) => {
      clearAutoAdvanceTimer();
      autoPlayPendingRef.current = false;
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        if (resetPosition) {
          audio.currentTime = 0;
          setCurrentTime(0);
        }
      }
      setIsPlaying(false);
      setAudioLoading(false);
      releaseAudio(audioOwnerRef.current);
    },
    [clearAutoAdvanceTimer],
  );

  const startPlayback = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || !activeAudioUrl) return;
    clearAutoAdvanceTimer();
    setAudioError("");
    acquireAudio(audioOwnerRef.current, () => {
      stopAudio(false);
    });
    audio.playbackRate = rate;
    setAudioLoading(true);
    try {
      await audio.play();
      setIsPlaying(true);
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === "AbortError") {
        return;
      }
      setIsPlaying(false);
      releaseAudio(audioOwnerRef.current);
      setAudioError("浏览器阻止了自动朗读，请再点一次“朗读本页”。");
    } finally {
      setAudioLoading(false);
    }
  }, [activeAudioUrl, clearAutoAdvanceTimer, rate, stopAudio]);

  useLearningPageContext(
    book && currentSpread
      ? {
          page_type: "picturebook_reader",
          activity_type: "reading",
          content_kind: "PICTUREBOOK",
          content_id: book.id,
          content_version: book.version,
          section_index: safePage,
          visible_section: `${book.title} · ${currentSpread.title}`,
          selected_text: currentSpread.text,
          knowledge_points: [book.topic],
        }
      : null,
  );

  useEffect(() => {
    let active = true;
    const cached = peekCached<StudentContent>(contentCacheKey);
    if (cached) setContent(cached.data);
    else setContent(null);
    setContentError("");
    void getStudentContent(undefined, scope)
      .then((result) => {
        if (active && (scope || result.stage === stage)) {
          setCached(contentCacheKey, result, { staleTimeMs: 60_000, maxAgeMs: 5 * 60_000 });
          setContent(result);
        }
      })
      .catch((caught) => {
        if (active && !cached) {
          setContentError(caught instanceof Error ? caught.message : "绘本书库暂时无法读取");
        }
      });
    return () => {
      active = false;
    };
  }, [stage, scope, account?.user.id, contentCacheKey]);

  // Fetch saved page index in parallel with student-content as soon as storyId is known.
  useEffect(() => {
    stopAudio(true);
    if (!storyId) {
      setLoading(false);
      return;
    }
    if (admin) {
      setPage(0);
      setLoading(false);
      setProgressError(null);
      return;
    }
    let active = true;
    setPage(0);
    setLoading(true);
    setProgressError(null);
    void getPicturebookProgress(storyId)
      .then((result) => {
        if (active) setPage(Math.max(result.page_index, 0));
      })
      .catch(() => {
        if (active) setProgressError("上次阅读位置暂时无法读取，已从第一段开始。");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [storyId, admin, account?.user.id, stopAudio]);

  // Sync playback speed to the active audio element.
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = rate;
    }
  }, [rate]);

  // Reset or seamlessly continue audio when page or voice changes.
  useEffect(() => {
    clearAutoAdvanceTimer();
    const audio = audioRef.current;
    setCurrentTime(0);
    setDuration(0);
    setAudioError("");
    if (!audio || !activeAudioUrl) {
      setIsPlaying(false);
      setAudioLoading(false);
      releaseAudio(audioOwnerRef.current);
      return;
    }
    audio.pause();
    audio.currentTime = 0;
    audio.playbackRate = rate;
    if (autoPlayPendingRef.current) {
      autoPlayPendingRef.current = false;
      audio.load();
      void startPlayback();
    } else {
      setIsPlaying(false);
      setAudioLoading(false);
      releaseAudio(audioOwnerRef.current);
    }
  }, [activeAudioUrl, clearAutoAdvanceTimer, rate, startPlayback]);

  // Ensure audio stops cleanly when leaving the page.
  useEffect(() => {
    const owner = audioOwnerRef.current;
    return () => {
      clearAutoAdvanceTimer();
      releaseAudio(owner);
    };
  }, [clearAutoAdvanceTimer]);

  const move = useCallback(
    async (next: number, keepPlaying = false) => {
      if (!book || saving) return;
      const bounded = Math.min(Math.max(next, 0), Math.max(0, book.pages.length - 1));
      if (bounded === safePage) return;
      clearAutoAdvanceTimer();
      autoPlayPendingRef.current = keepPlaying;
      if (!keepPlaying) {
        stopAudio(true);
      }
      if (admin) {
        setPage(bounded);
        window.requestAnimationFrame(() => pageHeading.current?.focus());
        return;
      }
      setSaving(true);
      setProgressError(null);
      try {
        const saved = await savePicturebookProgress(book.id, bounded);
        setPage(saved.page_index);
      } catch {
        setPage(bounded);
        setProgressError("已切换段落，但位置未保存。稍后可重新翻页保存；刷新后以账号记录为准。");
      } finally {
        setSaving(false);
        window.requestAnimationFrame(() => pageHeading.current?.focus());
      }
    },
    [admin, book, clearAutoAdvanceTimer, safePage, saving, stopAudio],
  );

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio || !activeAudioUrl) return;
    if (isPlaying) {
      stopAudio(false);
    } else {
      void startPlayback();
    }
  };

  const replayPage = () => {
    const audio = audioRef.current;
    if (!audio || !activeAudioUrl) return;
    audio.currentTime = 0;
    setCurrentTime(0);
    void startPlayback();
  };

  const handleVoiceChange = (nextVoice: string) => {
    const wasPlaying = isPlaying;
    if (wasPlaying) {
      autoPlayPendingRef.current = true;
    }
    selectVoice(nextVoice);
  };

  const handleAudioEnded = () => {
    setIsPlaying(false);
    setAudioLoading(false);
    if (autoContinue && book && safePage < book.pages.length - 1) {
      clearAutoAdvanceTimer();
      autoAdvanceTimerRef.current = window.setTimeout(() => {
        autoAdvanceTimerRef.current = null;
        void move(safePage + 1, true);
      }, 550);
    } else {
      releaseAudio(audioOwnerRef.current);
    }
  };

  const ask = () => {
    if (!book || !currentSpread) return;
    stopAudio(false);
    openCompanion({
      page_type: "picturebook_reader",
      activity_type: "reading",
      content_kind: "PICTUREBOOK",
      content_id: book.id,
      content_version: book.version,
      section_index: safePage,
      visible_section: `${book.title} · ${currentSpread.title}`,
      selected_text: currentSpread.text,
      knowledge_points: [book.topic],
      suggestedQuestion: book.question,
    });
  };

  if (contentError) {
    return (
      <main className="picturebook-page" role="alert">
        <h1>绘本暂时无法打开</h1>
        <p>{contentError}</p>
        <button type="button" onClick={() => window.location.reload()}>
          重新加载
        </button>
      </main>
    );
  }
  if (!content) {
    return (
      <main className="picturebook-page" role="status">
        正在读取绘本内容…
      </main>
    );
  }
  if (!storyId) {
    return (
      <main className="picturebook-page picturebook-library" data-testid="picturebook-library">
        <PageHeading title="绘本书库">
          <BackLink href={libraryReturn()} label="返回教学资料" />
        </PageHeading>
        <div className="picturebook-grid">
          {content.picturebooks.map((item) => {
            const hasAudio = item.pages.some((p) => Boolean(p.audio));
            return (
              <article key={item.id} className="picturebook-card">
                <img src={item.image} alt={`${item.title}封面插图`} loading="lazy" decoding="async" />
                <div>
                  <span className="picturebook-card-meta">
                    {item.topic} · {item.is_test_fixture ? "阅读示例" : "原创绘本"}
                    {hasAudio ? <em className="picturebook-audio-badge">含配音</em> : null}
                  </span>
                  <h2>{item.title}</h2>
                  <p>{item.subtitle}</p>
                  <a href={libraryDetailHref(`/picturebooks/${item.id}`)}>开始阅读 →</a>
                </div>
              </article>
            );
          })}
        </div>
        {!content.picturebooks.length && <p>当前学段没有绘本；可以从教学资料打开课程和资料。</p>}
        <p className="picturebook-source">
          全部绘本已内置语音朗读包，支持双音色切换、倍速播放与自动连读翻页。
        </p>
      </main>
    );
  }
  if (!book || !currentSpread) {
    return (
      <main className="picturebook-page">
        <h1>绘本不存在或当前学段不可用</h1>
        <BackLink href="/picturebooks" label="返回绘本书库" />
      </main>
    );
  }

  const isLastPage = safePage === book.pages.length - 1;
  const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <main className="picturebook-page" data-testid="picturebook-reader">
      <header className="picturebook-heading">
        <BackLink
          href={scope ? libraryReturn() : "/picturebooks"}
          label={`返回${scope ? "教学资料" : "绘本书库"}`}
        />
        <p className="eyebrow">
          {book.is_test_fixture ? "阅读示例" : "原创绘本"} · {book.topic}
        </p>
        <h1>{book.title}</h1>
        <p>{book.subtitle}</p>
      </header>

      <div className="picturebook-reader">
        <figure className="picturebook-figure">
          <img
            src={currentSpread.image ?? book.image}
            alt={`${book.title}·${currentSpread.title}插图`}
            decoding="async"
          />
          <figcaption>{currentSpread.caption ?? book.credit}</figcaption>
        </figure>

        <article
          aria-label="故事正文"
          className={isPlaying ? "picturebook-story-card is-reading" : "picturebook-story-card"}
        >
          {loading ? <p role="status">正在读取上次的阅读位置…</p> : null}

          <div className="picturebook-spread-meta">
            <span className="picturebook-counter">
              第 {safePage + 1} 段 / 共 {book.pages.length} 段
            </span>
            <nav className="picturebook-dots" aria-label="绘本段落跳转">
              {book.pages.map((item, idx) => (
                <button
                  key={`${book.id}-p-${idx}`}
                  type="button"
                  className={idx === safePage ? "picturebook-dot is-active" : "picturebook-dot"}
                  aria-label={`第 ${idx + 1} 段：${item.title}`}
                  aria-current={idx === safePage ? "step" : undefined}
                  disabled={loading || saving}
                  onClick={() => void move(idx, false)}
                >
                  {idx + 1}
                </button>
              ))}
            </nav>
          </div>

          {activeAudioUrl ? (
            <section className="picturebook-audio-bar" aria-label="绘本语音朗读">
              <audio
                ref={audioRef}
                src={activeAudioUrl}
                preload="metadata"
                onLoadedMetadata={(event) => {
                  const target = event.currentTarget;
                  setDuration(Number.isFinite(target.duration) ? target.duration : 0);
                  target.playbackRate = rate;
                }}
                onTimeUpdate={(event) => {
                  setCurrentTime(event.currentTarget.currentTime);
                }}
                onPlay={() => {
                  setIsPlaying(true);
                  setAudioLoading(false);
                }}
                onPause={() => {
                  setIsPlaying(false);
                }}
                onEnded={handleAudioEnded}
                onError={() => {
                  setIsPlaying(false);
                  setAudioLoading(false);
                  releaseAudio(audioOwnerRef.current);
                  setAudioError("本页语音暂时无法加载，请稍后重试。");
                }}
              />

              <div className="picturebook-audio-main">
                <button
                  type="button"
                  className={isPlaying ? "picturebook-play-btn is-playing" : "picturebook-play-btn"}
                  aria-pressed={isPlaying}
                  disabled={audioLoading}
                  onClick={togglePlay}
                >
                  {isPlaying ? (
                    <span className="picturebook-wave" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                  ) : (
                    <svg
                      className="picturebook-play-icon"
                      viewBox="0 0 20 20"
                      width="16"
                      height="16"
                      aria-hidden="true"
                    >
                      <path
                        d="M5.5 3.8a1 1 0 0 1 1.5-.86l9.4 5.2a1 1 0 0 1 0 1.72l-9.4 5.2A1 1 0 0 1 5.5 14.2V3.8Z"
                        fill="currentColor"
                      />
                    </svg>
                  )}
                  <span>
                    {audioLoading ? "准备中…" : isPlaying ? "暂停朗读" : "朗读本页"}
                  </span>
                </button>

                <button
                  type="button"
                  className="picturebook-tool-btn"
                  disabled={audioLoading}
                  onClick={replayPage}
                >
                  重听
                </button>

                <div className="picturebook-scrubber-wrap">
                  <label htmlFor={scrubberId} className="picturebook-sr-only">
                    朗读进度
                  </label>
                  <input
                    id={scrubberId}
                    type="range"
                    className="picturebook-scrubber"
                    min={0}
                    max={duration > 0 ? duration : 1}
                    step={0.1}
                    value={Math.min(currentTime, duration > 0 ? duration : 1)}
                    disabled={duration <= 0}
                    aria-valuetext={`${formatClock(currentTime)} / ${formatClock(duration)}`}
                    style={{
                      background: `linear-gradient(to right, #b4690e 0%, #b4690e ${progressPercent}%, #e8dfd0 ${progressPercent}%, #e8dfd0 100%)`,
                    }}
                    onChange={(event) => {
                      const next = Number(event.currentTarget.value);
                      if (audioRef.current && Number.isFinite(next)) {
                        audioRef.current.currentTime = next;
                        setCurrentTime(next);
                      }
                    }}
                  />
                  <span className="picturebook-time" aria-hidden="true">
                    {formatClock(currentTime)} / {formatClock(duration)}
                  </span>
                </div>
              </div>

              <div className="picturebook-audio-options">
                {hasMultipleVoices ? (
                  <div className="picturebook-select-group">
                    <label htmlFor={voiceSelectId}>音色</label>
                    <select
                      id={voiceSelectId}
                      value={voiceId}
                      onChange={(event) => handleVoiceChange(event.currentTarget.value)}
                    >
                      <NarrationVoiceOptions />
                    </select>
                  </div>
                ) : null}

                <div className="picturebook-select-group">
                  <label htmlFor={rateSelectId}>语速</label>
                  <select
                    id={rateSelectId}
                    value={String(rate)}
                    onChange={(event) => setRate(Number(event.currentTarget.value))}
                  >
                    {PLAYBACK_RATES.map((value) => (
                      <option key={value} value={String(value)}>
                        {value === 1 ? "正常 1.0×" : `${value}×`}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  className={autoContinue ? "picturebook-pill is-on" : "picturebook-pill"}
                  aria-pressed={autoContinue}
                  onClick={() => setAutoContinue((prev) => !prev)}
                >
                  连读翻页
                </button>

                <button
                  type="button"
                  className={showPinyin ? "picturebook-pill is-on" : "picturebook-pill"}
                  aria-pressed={showPinyin}
                  onClick={() => setShowPinyin((prev) => !prev)}
                >
                  显示拼音
                </button>
              </div>

              {audioError ? (
                <p className="picturebook-audio-error" role="alert">
                  {audioError}
                </p>
              ) : null}
            </section>
          ) : null}

          <h2 ref={pageHeading} tabIndex={-1}>
            <PinyinText text={currentSpread.title} enabled={showPinyin} />
          </h2>
          <p className="picturebook-body-text">
            <PinyinText text={currentSpread.text} enabled={showPinyin} />
          </p>

          {isLastPage && book.question ? (
            <div className="picturebook-reflection" aria-label="读完想一想">
              <span className="picturebook-reflection-tag">读完想一想</span>
              <p>{book.question}</p>
            </div>
          ) : null}

          {progressError && (
            <p className="picturebook-progress-error" role="alert">
              {progressError}
            </p>
          )}

          <div className="picturebook-actions">
            <button
              type="button"
              className="secondary"
              disabled={loading || saving || safePage === 0}
              onClick={() => void move(safePage - 1, false)}
            >
              上一段
            </button>
            <button
              type="button"
              disabled={loading || saving}
              onClick={() => (!isLastPage ? void move(safePage + 1, false) : ask())}
            >
              {!isLastPage ? (saving ? "正在保存…" : "下一段") : "读完了，问问老师"}
            </button>
          </div>
          <button type="button" className="picturebook-ask" onClick={ask}>
            和老师聊这个故事
          </button>
        </article>
      </div>

      <p className="picturebook-source">
        {book.credit ? <>{book.credit}。</> : null}
        {book.credit_url ? (
          <>
            <a href={book.credit_url} target="_blank" rel="noreferrer">
              原书出处
            </a>
            。
          </>
        ) : null}
        {admin ? "管理员阅读不写入学生进度。" : "阅读位置保存在当前账号。"}
      </p>
    </main>
  );
}
