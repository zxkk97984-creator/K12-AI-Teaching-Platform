import { useCallback, useEffect, useState } from "react";
import { isNarrationVoice, type NarrationVoice } from "./narrationVoices";

export const narrationVoiceStorageKey = (userId?: string) => `k12:narration:voice:${userId}:v1`;
const preferenceEvent = "narration:voice-preference";

function stored(key: string) {
  try { return localStorage.getItem(key) ?? ""; } catch { return ""; }
}

function asVoice(value: string): NarrationVoice {
  return isNarrationVoice(value) ? value : "stella";
}

function asRate(value: string) {
  const rate = Number(value);
  return [0.8, 1, 1.2, 1.5].includes(rate) ? rate : 1;
}

/** Share the DeepSeek voice and playback speed across learning surfaces on this device. */
export function useNarrationVoice(storageKey: string) {
  const rateKey = `${storageKey}:rate`;
  const [selection, setSelection] = useState(() => ({ key: storageKey, id: asVoice(stored(storageKey)) }));
  const [speed, setSpeed] = useState(() => ({ key: rateKey, value: asRate(stored(rateKey)) }));
  const voiceId = selection.key === storageKey ? selection.id : asVoice(stored(storageKey));
  const rate = speed.key === rateKey ? speed.value : asRate(stored(rateKey));

  const selectVoice = useCallback((id: string) => {
    if (!isNarrationVoice(id)) return;
    try { localStorage.setItem(storageKey, id); } catch { /* session-only */ }
    setSelection({ key: storageKey, id });
    window.dispatchEvent(new CustomEvent(preferenceEvent, { detail: { key: storageKey, id } }));
  }, [storageKey]);

  const setRate = useCallback((value: number) => {
    const safe = asRate(String(value));
    try { localStorage.setItem(rateKey, String(safe)); } catch { /* session-only */ }
    setSpeed({ key: rateKey, value: safe });
    window.dispatchEvent(new CustomEvent(preferenceEvent, { detail: { key: rateKey, id: String(safe) } }));
  }, [rateKey]);

  useEffect(() => {
    const restoreVoice = () => setSelection({ key: storageKey, id: asVoice(stored(storageKey)) });
    const restoreRate = () => setSpeed({ key: rateKey, value: asRate(stored(rateKey)) });
    restoreVoice();
    restoreRate();
    const localChange = (event: Event) => {
      const detail = (event as CustomEvent<{ key: string; id: string }>).detail;
      if (detail?.key === storageKey) setSelection({ key: storageKey, id: asVoice(detail.id) });
      if (detail?.key === rateKey) setSpeed({ key: rateKey, value: asRate(detail.id) });
    };
    const storedChange = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) restoreVoice();
      if (event.key === rateKey || event.key === null) restoreRate();
    };
    window.addEventListener(preferenceEvent, localChange);
    window.addEventListener("storage", storedChange);
    return () => {
      window.removeEventListener(preferenceEvent, localChange);
      window.removeEventListener("storage", storedChange);
    };
  }, [storageKey, rateKey]);

  return { voiceId, selectVoice, rate, setRate };
}
