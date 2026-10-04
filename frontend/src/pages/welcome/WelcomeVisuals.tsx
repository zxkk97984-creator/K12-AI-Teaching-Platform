import { Link } from "react-router-dom";

export function WelcomeBrand() {
  return <Link className="welcome-brand" to="/" aria-label="霜铃 K12 产品介绍">
    <img src="/shuangling-brand.svg" width="36" height="36" alt="" />
    <span><strong>霜铃 K12</strong><small>让好奇，成为学习的开始</small></span>
  </Link>;
}

export function WelcomeIcon({ kind }: { kind: "book" | "chat" | "practice" | "code" | "memory" | "arrow" | "eye" | "eye-off" }) {
  const props = { viewBox: "0 0 24 24", width: 24, height: 24, fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  if (kind === "book") return <svg {...props}><path d="M12 5c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1Zm0 0v15M6 8h3m6 0h3M6 12h3m6 0h3" /></svg>;
  if (kind === "chat") return <svg {...props}><path d="M20 15a3 3 0 0 1-3 3H9l-5 3V6a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3Z" /><path d="M8 8h8M8 12h5" /></svg>;
  if (kind === "practice") return <svg {...props}><rect x="4" y="3" width="16" height="18" rx="3" /><path d="m8 9 2 2 5-5M8 15h8" /></svg>;
  if (kind === "code") return <svg {...props}><path d="m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16" /></svg>;
  if (kind === "memory") return <svg {...props}><path d="M8 3h8v4l3 4v10H5V11l3-4ZM9 3v4h6V3M8 14h8m-8 3h5" /><circle cx="12" cy="11" r="1" /></svg>;
  if (kind === "arrow") return <svg {...props}><path d="M4 12h16m-6-6 6 6-6 6" /></svg>;
  return <svg {...props}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />{kind === "eye-off" && <path d="m3 3 18 18" />}</svg>;
}

// Original vector artwork shared by the two public pages; no external assets.
export function ExplorationArtwork() {
  return <svg className="welcome-art" viewBox="0 0 560 470" fill="none" aria-hidden="true">
    <circle cx="292" cy="230" r="176" fill="var(--welcome-paper)" />
    <circle cx="292" cy="230" r="204" stroke="var(--welcome-line)" strokeDasharray="3 9" />
    <path d="M80 300c42-180 369-224 423-81 42 111-174 186-322 141" stroke="var(--welcome-line)" />
    <g className="welcome-art-sun"><circle cx="427" cy="91" r="34" fill="var(--welcome-gold)" /><path d="M427 42V31m0 120v-11M378 91h-11m120 0h-11M392 56l-8-8m86 86-8-8m-70 0-8 8m86-86-8 8" stroke="var(--welcome-gold-ink)" strokeWidth="2" strokeLinecap="round" /><path d="M416 91h1m20 0h1m-18 10c4 4 9 4 13 0" stroke="var(--welcome-ink)" strokeWidth="3" strokeLinecap="round" /></g>
    <g className="welcome-art-book">
      <ellipse cx="291" cy="354" rx="168" ry="19" fill="var(--welcome-ink)" opacity=".07" />
      <path d="m120 244 167 42 156-61 6 101-155 62-167-42Z" fill="var(--welcome-blue)" stroke="var(--welcome-ink)" strokeWidth="2" strokeLinejoin="round" />
      <path d="m123 233 164 42 153-59v103l-153 57-164-43Z" fill="#fffefa" stroke="var(--welcome-ink)" strokeWidth="2" strokeLinejoin="round" />
      <path d="M124 226c71-24 129-5 164 35 36-49 99-74 151-65v112c-66-8-117 16-151 57-49-38-104-53-164-28Z" fill="#fffefa" stroke="var(--welcome-ink)" strokeWidth="2" strokeLinejoin="round" />
      <path d="M288 261v104" stroke="var(--welcome-ink)" strokeWidth="2" />
      <path d="M149 256c40-8 72 1 111 23m-111 3c40-8 72 1 111 23m-111 3c40-8 72 1 111 23M314 267c29-24 62-36 97-38m-97 64c29-24 62-36 97-38m-97 64c29-24 62-36 97-38" stroke="var(--welcome-line-dark)" strokeWidth="3" strokeLinecap="round" />
      <path d="m347 306 18-8v49l-9-3-9 10Z" fill="var(--welcome-gold)" stroke="var(--welcome-gold-ink)" />
    </g>
    <g className="welcome-art-sprout"><path d="M280 235V112" stroke="var(--welcome-ink)" strokeWidth="2" strokeLinecap="round" /><path d="M279 196c-48 0-72-20-73-61 40-1 72 18 73 61Z" fill="var(--welcome-mint)" stroke="var(--welcome-ink)" strokeWidth="2" /><path d="M281 164c48 0 71-30 71-63-38 0-71 24-71 63Z" fill="var(--welcome-mint)" stroke="var(--welcome-ink)" strokeWidth="2" /><path d="m218 148 61 48m1-32 58-48" stroke="var(--welcome-ink)" strokeWidth="1.5" /></g>
    <g className="welcome-art-orbit"><rect x="70" y="142" width="59" height="59" rx="16" fill="var(--welcome-blue-soft)" transform="rotate(-12 70 142)" /><path d="m87 162-8 11 11 7m17-21 11 8-8 11m-12-22-4 27" stroke="var(--welcome-ink)" strokeWidth="2" strokeLinecap="round" /><path d="m475 284 7 15 17 2-12 12 2 17-14-8-15 7 3-17-11-13 17-1Z" fill="var(--welcome-gold)" stroke="var(--welcome-gold-ink)" strokeWidth="1.5" /><circle cx="162" cy="79" r="6" fill="var(--welcome-blue)" /><circle cx="80" cy="339" r="8" fill="var(--welcome-mint)" /><path d="M373 397h16m-8-8v16" stroke="var(--welcome-gold-ink)" strokeWidth="2" strokeLinecap="round" /></g>
  </svg>;
}
