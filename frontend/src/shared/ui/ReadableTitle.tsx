const words = typeof Intl.Segmenter === "function" ? new Intl.Segmenter("zh-CN", { granularity: "word" }) : null;

/** Keep short words together on narrow screens without changing title text. */
export function ReadableTitle({ text }: { text: string }) {
  if (!words) return <>{text}</>;
  const chunks = Array.from(words.segment(text));
  // Keep a short auxiliary with its verb, so “会学习” does not leave 会 alone.
  for (let i = 0; i < chunks.length - 1; i++) {
    const next = chunks[i + 1];
    if (["会", "能", "可"].includes(chunks[i].segment) && next.isWordLike && /^[\p{Script=Han}]{1,6}$/u.test(next.segment)) {
      chunks[i] = { ...chunks[i], segment: chunks[i].segment + next.segment };
      chunks.splice(i + 1, 1);
    }
  }
  return <>{chunks.map(({ segment, isWordLike, index }) =>
    isWordLike ? <span className={segment.length > 18 ? "readable-title-word-long" : "readable-title-word"} key={index}>{segment}</span> : segment,
  )}</>;
}
