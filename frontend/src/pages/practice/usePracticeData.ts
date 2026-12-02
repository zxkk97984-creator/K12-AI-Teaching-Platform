import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAccount } from "../../features/identity/AccountContext";
import { navigate } from "../../features/identity/session";
import {
  listQuizSessions,
  listStudentQuizJobs,
  repeatQuizSession,
  retryQuizGeneration,
  setQuizFavorite,
  type StudentGenerationJob,
} from "../../features/quiz/api";
import type { QuizSessionDTO } from "../../features/quiz/types";
import { listInteractive, type InteractiveItem } from "../../features/interactive/api";
import { invalidateCache, peekCached, setCached } from "../../shared/cache/readCache";

type CachedPracticeData = {
  quizzes: QuizSessionDTO[];
  jobs: StudentGenerationJob[];
  resources: InteractiveItem[];
};

function visibleJobs(items: StudentGenerationJob[]): StudentGenerationJob[] {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  return items.filter((job) => {
    if (job.status === "QUEUED" || job.status === "RUNNING") return true;
    if ((job.status === "FAILED" || job.status === "REJECTED") && !job.quiz_session_id) {
      const ts = job.created_at ? Date.parse(job.created_at) : Date.now();
      return !Number.isFinite(ts) || ts >= cutoff;
    }
    return false;
  });
}

/** The catalogue and history share owned data and actions, but not page state. */
export function usePracticeData(history = false) {
  const account = useAccount();
  const location = useLocation();
  const cacheKey = `practice:${account?.user.id ?? "anon"}:${account?.profile?.stage ?? ""}:${history ? "history" : "hub"}`;
  const initialCached = peekCached<CachedPracticeData>(cacheKey)?.data ?? null;
  const [quizzes, setQuizzes] = useState<QuizSessionDTO[]>(() => initialCached?.quizzes ?? []);
  const [jobs, setJobs] = useState<StudentGenerationJob[]>(() => initialCached?.jobs ?? []);
  const [resources, setResources] = useState<InteractiveItem[]>(() => initialCached?.resources ?? []);
  const [loading, setLoading] = useState(() => !initialCached);
  const [errors, setErrors] = useState<string[]>([]);
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const busyRef = useRef(false);
  const [retry, setRetry] = useState(0);
  const scrollKey = `k12:practice-scroll:${account?.user.id}:${location.pathname}:${location.search}`;
  const scrollRef = useRef(0);

  useEffect(() => {
    let active = true;
    const cached = retry === 0 ? peekCached<CachedPracticeData>(cacheKey) : null;
    if (cached) {
      setQuizzes(cached.data.quizzes);
      setJobs(cached.data.jobs);
      setResources(cached.data.resources);
      setLoading(false);
    } else {
      setLoading(true); setQuizzes([]); setJobs([]); setResources([]);
    }
    setErrors([]);
    void Promise.allSettled([
      history ? listQuizSessions() : Promise.resolve({ items: [] as QuizSessionDTO[], total: 0 }),
      history ? Promise.resolve({ items: [] as InteractiveItem[] }) : listInteractive(account?.profile?.stage?.startsWith("PRIMARY") ? "GAME" : undefined),
      history ? listStudentQuizJobs().catch(() => ({ items: [] as StudentGenerationJob[] })) : Promise.resolve({ items: [] as StudentGenerationJob[] }),
    ]).then(([quiz, catalog, jobList]) => {
      if (!active) return;
      const failures: string[] = [];
      let nextQuizzes = cached?.data.quizzes ?? [];
      let nextResources = cached?.data.resources ?? [];
      let nextJobs = cached?.data.jobs ?? [];
      if (quiz.status === "fulfilled") {
        nextQuizzes = quiz.value.items.filter(item => item.stage === account?.profile?.stage);
        setQuizzes(nextQuizzes);
      } else failures.push("题目练习暂时无法读取");
      if (catalog.status === "fulfilled") {
        nextResources = catalog.value.items.filter(item => item.stage === account?.profile?.stage);
        setResources(nextResources);
      } else failures.push("互动内容暂时无法读取");
      if (jobList.status === "fulfilled") {
        nextJobs = visibleJobs(jobList.value.items);
        setJobs(nextJobs);
      }
      if (failures.length === 0) {
        setCached(cacheKey, { quizzes: nextQuizzes, jobs: nextJobs, resources: nextResources }, { staleTimeMs: 20_000, maxAgeMs: 5 * 60_000 });
      }
      setErrors(cached && failures.length ? [] : failures); setLoading(false);
    });
    return () => { active = false; };
  }, [account?.user.id, account?.profile?.stage, history, retry, cacheKey]);

  // Poll in-flight quiz generation jobs every 2.5s and refresh quiz list when they finish.
  const hasRunningJobs = history && jobs.some((job) => job.status === "QUEUED" || job.status === "RUNNING");
  useEffect(() => {
    if (!hasRunningJobs) return;
    let active = true;
    const timer = window.setInterval(async () => {
      try {
        const next = await listStudentQuizJobs();
        if (!active) return;
        const stillRunning = next.items.some((job) => job.status === "QUEUED" || job.status === "RUNNING");
        setJobs(visibleJobs(next.items));
        if (!stillRunning) {
          const fresh = await listQuizSessions().catch(() => null);
          if (active && fresh) {
            setQuizzes(fresh.items.filter((item) => item.stage === account?.profile?.stage));
          }
        }
      } catch {
        // Ignore transient poll errors; next interval retries.
      }
    }, 2500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [hasRunningJobs, account?.profile?.stage]);

  useEffect(() => {
    const remember = () => { scrollRef.current = window.scrollY; };
    window.addEventListener("scroll", remember, { passive: true });
    return () => { window.removeEventListener("scroll", remember); sessionStorage.setItem(scrollKey, String(scrollRef.current)); };
  }, [scrollKey]);
  useEffect(() => {
    if (loading) return;
    const stored = Number(sessionStorage.getItem(scrollKey) ?? 0);
    const frame = requestAnimationFrame(() => { const position = Number.isFinite(stored) ? stored : 0; scrollRef.current = position; window.scrollTo(0, position); });
    return () => cancelAnimationFrame(frame);
  }, [loading, scrollKey]);

  async function mutate(id: string, action: "repeat" | "favorite", returnTo: string, current = false) {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(id); setActionError("");
    try {
      if (action === "repeat") {
        const quiz = await repeatQuizSession(id);
        invalidateCache("practice:");
        invalidateCache("workbench:");
        navigate(quizHref(quiz, returnTo));
      } else {
        const saved = await setQuizFavorite(id, !current);
        setQuizzes((items) => {
          const next = items.map((item) => item.id === id ? { ...item, is_favorite: saved.is_favorite } : item);
          const cached = peekCached<CachedPracticeData>(cacheKey);
          if (cached) setCached(cacheKey, { ...cached.data, quizzes: next }, { staleTimeMs: 20_000, maxAgeMs: 5 * 60_000 });
          return next;
        });
      }
    } catch { setActionError(action === "repeat" ? "新一轮练习没有创建成功，请重试。" : "收藏没有保存成功，请重试。"); }
    finally { busyRef.current = false; setBusy(null); }
  }

  const retryJob = useCallback(async (jobId: string) => {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(jobId); setActionError("");
    try {
      const { job } = await retryQuizGeneration(jobId);
      setJobs((items) => visibleJobs(items.map((item) => (item.id === jobId ? job : item))));
    } catch {
      setActionError("继续补齐出题失败，请稍后重试。");
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  }, []);

  return { quizzes, jobs, resources, loading, errors, actionError, busy, mutate, retryJob, reload: () => setRetry(value => value + 1) };
}

export function quizHref(quiz: QuizSessionDTO, returnTo: string) {
  return `/practice/sessions/${encodeURIComponent(quiz.id)}?${quiz.status === "COMPLETED" ? "view=result&" : ""}returnTo=${encodeURIComponent(returnTo)}`;
}
