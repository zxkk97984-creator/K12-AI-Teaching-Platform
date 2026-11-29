import { NarrationVoiceOptions } from "../../features/interactive/NarrationVoiceOptions";
import { narrationVoiceStorageKey, useNarrationVoice } from "../../features/interactive/useNarrationVoice";

export function NarrationSettings({ userId }: { userId: string }) {
  const { voiceId, selectVoice, rate, setRate } = useNarrationVoice(narrationVoiceStorageKey(userId));

  return (
    <>
      <label className="settings-field" id="settings-narration-voice">
        <span>DeepSeek 朗读音色</span>
        <select aria-label="DeepSeek 朗读音色" value={voiceId} onChange={(event) => selectVoice(event.target.value)}>
          <NarrationVoiceOptions />
        </select>
        <small>对话、课文和互动课件共用该音色，下一次朗读生效。</small>
      </label>
      <label className="settings-field">
        <span>朗读语速</span>
        <select aria-label="朗读语速" value={rate} onChange={(event) => setRate(Number(event.target.value))}>
          {[0.8, 1, 1.2, 1.5].map((value) => <option key={value} value={value}>{value} 倍</option>)}
        </select>
      </label>
    </>
  );
}
