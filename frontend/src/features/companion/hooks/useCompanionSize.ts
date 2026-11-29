import { useEffect, useState } from "react";

export const COMPANION_SIZE_VALUES = {
  auto: { label: "自动", header: { slot: 48, avatar: 42 }, code: { slot: 44, avatar: 36 }, interactive: { avatar: 54 }, sprite: 104 },
  small: { label: "小号", header: { slot: 48, avatar: 30 }, code: { slot: 44, avatar: 26 }, interactive: { avatar: 36 }, sprite: 64 },
  medium: { label: "中号", header: { slot: 48, avatar: 42 }, code: { slot: 44, avatar: 36 }, interactive: { avatar: 46 }, sprite: 104 },
  large: { label: "大号", header: { slot: 56, avatar: 50 }, code: { slot: 56, avatar: 46 }, interactive: { avatar: 54 }, sprite: 168 },
} as const;

export type CompanionSize = keyof typeof COMPANION_SIZE_VALUES;
const SIZE_EVENT = "companion:size-preference";

function isCompanionSize(value: string | null): value is CompanionSize {
  return value !== null && Object.hasOwn(COMPANION_SIZE_VALUES, value);
}

function readSize(key: string): CompanionSize {
  try {
    const value = localStorage.getItem(key);
    if (isCompanionSize(value)) return value;
  } catch { /* Use auto when storage is unavailable. */ }
  return "auto";
}

export function useCompanionSize(userId: string) {
  const key = "k12:companion:" + userId + ":size:v1";
  const [saved, setSaved] = useState(() => ({ key, value: readSize(key) }));
  const value = saved.key === key ? saved.value : readSize(key);

  useEffect(() => {
    if (saved.key !== key) setSaved({ key, value: readSize(key) });
  }, [key, saved.key]);

  useEffect(() => {
    const current = COMPANION_SIZE_VALUES[value];
    document.documentElement.style.setProperty("--companion-slot-size", String(current.header.slot) + "px");
    document.documentElement.style.setProperty("--companion-code-slot-size", String(current.code.slot) + "px");
  }, [value]);

  useEffect(() => {
    const onLocal = (event: Event) => {
      const detail = (event as CustomEvent<{ userId: string; size: CompanionSize }>).detail;
      if (detail?.userId === userId && isCompanionSize(detail.size)) setSaved({ key, value: detail.size });
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === key || event.key === null) setSaved({ key, value: readSize(key) });
    };
    window.addEventListener(SIZE_EVENT, onLocal);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(SIZE_EVENT, onLocal);
      window.removeEventListener("storage", onStorage);
    };
  }, [key, userId]);

  const selectSize = (next: string) => {
    if (!isCompanionSize(next)) return;
    try { localStorage.setItem(key, next); } catch { /* Keep the in-memory choice. */ }
    setSaved({ key, value: next });
    window.dispatchEvent(new CustomEvent(SIZE_EVENT, { detail: { userId, size: next } }));
  };
  return [value, selectSize] as const;
}
