import { NARRATION_VOICES } from "./narrationVoices";

export function NarrationVoiceOptions() {
  return <>{Object.entries(NARRATION_VOICES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</>;
}
