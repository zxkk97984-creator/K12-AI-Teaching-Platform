import { useState } from "react";
import type { Stage } from "../identity/types";

/** Decorative home-only assets. They never carry learning data or controls. */
export function HomeArtwork({ stage }: { stage: Stage }) {
  const [imageFailed, setImageFailed] = useState(false);
  const primary = stage.startsWith("PRIMARY");
  const source = stage === "JUNIOR" ? "junior-books" : stage === "SENIOR" ? "senior-mountains" : "primary-meadow";
  return <div className={`home-art home-art--${stage.toLowerCase()}${primary ? " primary-home-art" : ""}`} aria-hidden="true">
    {stage !== "PRIMARY_UPPER" ? !imageFailed && <img src={`/student-themes/${source}.webp`} alt="" decoding="async" onError={() => setImageFailed(true)} /> :
      <svg className="primary-home-book-scene" viewBox="0 0 360 220" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M35 52c0-10 8-18 18-18 8 0 14 4 17 11 3-2 6-3 9-3 8 0 14 6 14 14H35zM269 95c0-8 6-14 14-14 6 0 11 3 13 8 2-1 4-2 6-2 6 0 11 5 11 11h-44z" fill="#fff" />
        <path d="M0 182c69-28 127-19 193-1 66 18 110-19 167-26v65H0z" fill="#e1efdf" />
        <path d="M0 205c101-26 212 19 360-16v31H0z" fill="#edf5e9" />
        <path d="M119 76c37-26 82 16 118-23" stroke="#b2ccde" strokeWidth="1.8" strokeDasharray="5 7" strokeLinecap="round" />
        <path d="m230 47 67-26-23 60-18-23-26-11z" fill="#fff0b7" stroke="#c3a456" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="m256 58 41-37-30 45" stroke="#c3a456" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M106 126c29-15 54-15 82 0 28-15 53-15 82 0v60c-29-12-54-12-82 1-28-13-53-13-82-1z" fill="#dbe8f2" />
        <path d="M106 117c29-13 54-13 82 2 28-15 53-15 82-2v60c-29-12-54-12-82 3-28-15-53-15-82-3z" fill="#fff" stroke="#6088a6" strokeWidth="2" strokeLinejoin="round" />
        <path d="M188 119v61M124 136c15-5 30-4 45 1M124 149c15-5 30-4 45 1M207 136c15-5 30-4 45 1M207 149c15-5 30-4 45 1" stroke="#a4bdcf" strokeWidth="2" strokeLinecap="round" />
        <path d="M215 114v24l7-4 7 4v-27" fill="#f5d887" />
        <path d="M70 170v-14m-5 5 10 4M307 179v-17m-5 4 10 4" stroke="#99bc96" strokeWidth="2" strokeLinecap="round" />
      </svg>}
  </div>;
}

// Reuse the product's book, game and history paths without changing the shared
// navigation icon component or importing the application layout into a page.
export function HomeIcon({ kind }: { kind: "game" | "book" | "history" | "practice" | "interactive" | "code" }) {
  return <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {kind === "game" ? <><path d="M7 8h10a4 4 0 0 1 4 4l1 6a2 2 0 0 1-3.4 1.8L16 17H8l-2.6 2.8A2 2 0 0 1 2 18l1-6a4 4 0 0 1 4-4Z" /><path d="M7 11v5m-2.5-2.5h5" /><circle cx="16" cy="12" r=".6" /><circle cx="18" cy="14" r=".6" /></>
      : kind === "interactive" ? <><rect x="3" y="4" width="18" height="13" rx="2" /><path d="m10 8 5 3-5 3zM8 21h8M12 17v4" /></>
      : kind === "code" ? <path d="m8 5-6 7 6 7m8-14 6 7-6 7M14 3l-4 18" />
      : kind === "history" ? <path d="M3 10a9 9 0 1 1 2 8M3 4v6h6M12 7v5l3 2" />
      : kind === "practice" ? <><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h5" /></>
      : <><path d="M3 4h7l2 2 2-2h7v16h-7l-2 1-2-1H3zM12 6v15" /><path d="M6 9h3M6 13h3M15 9h3M15 13h3" /></>}
  </svg>;
}
