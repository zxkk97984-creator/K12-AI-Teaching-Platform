import { useCallback, useState } from "react";

export type CompanionDisplayMode = "compact" | "full";

function readMode(key: string, fallback: CompanionDisplayMode): CompanionDisplayMode {
  try {
    const saved = localStorage.getItem(key);
    return saved === "full" || saved === "compact" ? saved : fallback;
  } catch {
    return fallback;
  }
}

/** Appearance is a bounded, account-scoped preference in this browser. */
export function useCompanionDisplayMode(userId: string, fallback: CompanionDisplayMode = "compact") {
  const key = `k12:companion:${userId}:display:v1`;
  const [saved, setSaved] = useState(() => ({ key, mode: readMode(key, fallback) }));
  const mode = saved.key === key ? saved.mode : readMode(key, fallback);
  if (saved.key !== key) setSaved({ key, mode });

  const selectMode = useCallback((next: CompanionDisplayMode) => {
    if (next !== "full" && next !== "compact") return;
    try { localStorage.setItem(key, next); } catch { /* In-memory choice still works. */ }
    setSaved({ key, mode: next });
  }, [key]);

  return [mode, selectMode] as const;
}
