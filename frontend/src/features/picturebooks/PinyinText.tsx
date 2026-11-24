import { useMemo } from "react";
import { pinyin } from "pinyin-pro";

export function PinyinText({ text, enabled }: { text: string; enabled: boolean }) {
  const characters = useMemo(() => enabled ? pinyin(text, { type: "all" }) : [], [text, enabled]);
  if (!enabled) return <>{text}</>;
  return <span className="picturebook-pinyin" aria-label={text}>
    <span aria-hidden="true">{characters.map((character, index) => character.isZh
      ? <ruby key={index}>{character.origin}<rt>{character.pinyin}</rt></ruby>
      : <span key={index}>{character.origin}</span>)}</span>
  </span>;
}
