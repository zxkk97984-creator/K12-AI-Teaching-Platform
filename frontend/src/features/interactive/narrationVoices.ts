export const NARRATION_VOICES = {
  stella: "海星（女声）",
  tide: "暗潮（男声）",
} as const;

export type NarrationVoice = keyof typeof NARRATION_VOICES;

export function isNarrationVoice(value: string): value is NarrationVoice {
  return Object.hasOwn(NARRATION_VOICES, value);
}
