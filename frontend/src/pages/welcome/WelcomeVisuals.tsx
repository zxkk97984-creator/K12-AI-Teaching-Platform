import { Link } from "react-router-dom";
import type { Stage } from "../../features/identity/types";

export function WelcomeBrand() {
  return (
    <Link className="welcome-brand" to="/" aria-label="霜铃 K12 产品介绍">
      <span className="welcome-brand-seal" aria-hidden="true">
        <img src="/shuangling-brand.svg" width="24" height="24" alt="" />
      </span>
      <span>
        <strong>霜铃 K12</strong>
        <small>让好奇，成为学习的开始</small>
      </span>
    </Link>
  );
}

export type WelcomeIconKind =
  | "book"
  | "chat"
  | "practice"
  | "code"
  | "memory"
  | "arrow"
  | "eye"
  | "eye-off"
  | "check";

export function WelcomeIcon({ kind }: { kind: WelcomeIconKind }) {
  const props = {
    viewBox: "0 0 24 24",
    width: 24,
    height: 24,
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.55,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };
  if (kind === "book") {
    return (
      <svg {...props}>
        <path d="M12 5.5c-2.8-1.9-6-2-9-1v14.8c3-1 6.2-.9 9 1 2.8-1.9 6-2 9-1V4.5c-3-1-6.2-.9-9 1Z" />
        <path d="M12 5.5v14.8M6.2 8.8h2.8m6 0h2.8M6.2 12.6h2.8m6 0h2.8" />
      </svg>
    );
  }
  if (kind === "chat") {
    return (
      <svg {...props}>
        <path d="M20 14.5a3 3 0 0 1-3 3H9.2L4 20.5V6.5a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3Z" />
        <path d="M8.5 9h7M8.5 12.8h4.5" />
      </svg>
    );
  }
  if (kind === "practice") {
    return (
      <svg {...props}>
        <rect x="4" y="3.5" width="16" height="17" rx="2" />
        <path d="m8.2 9.4 2 2 5.2-5M8.2 15.6h7.6" />
      </svg>
    );
  }
  if (kind === "code") {
    return (
      <svg {...props}>
        <path d="m7.5 7.5-4.5 4.5 4.5 4.5m9-9 4.5 4.5-4.5 4.5M14 4.5l-4 15" />
      </svg>
    );
  }
  if (kind === "memory") {
    return (
      <svg {...props}>
        <path d="M8.2 3.5h7.6v3.6l3 4.2v9.2H5.2v-9.2l3-4.2Z" />
        <path d="M9.2 3.5v3.6h5.6V3.5M8.5 14.2h7m-7 3.2h4.4" />
        <circle cx="12" cy="11" r="1" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (kind === "arrow") {
    return (
      <svg {...props}>
        <path d="M4.5 12h15m-5.5-5.5L19.5 12 14 17.5" />
      </svg>
    );
  }
  if (kind === "check") {
    return (
      <svg {...props}>
        <path d="m5.5 12.5 4.2 4.2 8.8-9.2" />
      </svg>
    );
  }
  return (
    <svg {...props}>
      <path d="M2.2 12s3.6-6.5 9.8-6.5 9.8 6.5 9.8 6.5-3.6 6.5-9.8 6.5S2.2 12 2.2 12Z" />
      <circle cx="12" cy="12" r="2.9" />
      {kind === "eye-off" && <path d="m3.5 3.5 17 17" />}
    </svg>
  );
}

/**
 * Miniature fine-print vignette for each of the 4 learning stages, drawn in
 * risograph offset flat fills + crisp fountain-pen sumi linework.
 */
export function StageVignette({ stage }: { stage: Stage }) {
  if (stage === "PRIMARY_LOWER") {
    return (
      <svg className="welcome-stage-vignette" viewBox="0 0 88 72" fill="none" aria-hidden="true">
        {/* Offset ochre sun & sage apple/leaf plate */}
        <circle cx="62" cy="22" r="13" fill="#ebd088" />
        <circle cx="37" cy="44" r="17" fill="#d9e7dc" />
        <path
          d="M34 55c-8.5 0-14-6.4-14-14.5 0-7.5 4.8-13.2 11.4-13.2 2.4 0 3.7.9 4.6 1.5.9-.6 2.2-1.5 4.6-1.5 6.6 0 11.4 5.7 11.4 13.2 0 8.1-5.5 14.5-14 14.5-1.5 0-2.6-.4-4 0Z"
          fill="#f8ebe6"
          stroke="#1e201f"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path d="M36 28.5c.3-4.8 2.4-8.2 5.4-10.2" stroke="#1e201f" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M37.5 24c4.5-2.5 9-1.8 11.5.8-3.2 3-7.6 3.5-11.5-.8Z" fill="#9ebda6" stroke="#1e201f" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M62 4v5m0 26v5M44 22h5m26 0h5" stroke="#9a6c20" strokeWidth="1.3" strokeLinecap="round" />
      </svg>
    );
  }
  if (stage === "PRIMARY_UPPER") {
    return (
      <svg className="welcome-stage-vignette" viewBox="0 0 88 72" fill="none" aria-hidden="true">
        {/* Binary card pair — risograph indigo & ochre */}
        <rect x="14" y="16" width="28" height="40" rx="2" fill="#dce7ee" />
        <rect x="10" y="13" width="28" height="40" rx="2" fill="#fcfaf4" stroke="#1e201f" strokeWidth="1.5" />
        <rect x="48" y="21" width="28" height="40" rx="2" fill="#f1dfae" />
        <rect x="44" y="18" width="28" height="40" rx="2" fill="#fcfaf4" stroke="#1e201f" strokeWidth="1.5" />
        <circle cx="24" cy="33" r="6.5" stroke="#223b4c" strokeWidth="1.8" />
        <path d="M58 27v13m-3.2-9.5L58 27m-3.5 13h7" stroke="#b3492f" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M16 45h16M50 50h16" stroke="#beb39f" strokeWidth="1.3" strokeLinecap="round" />
      </svg>
    );
  }
  if (stage === "JUNIOR") {
    return (
      <svg className="welcome-stage-vignette" viewBox="0 0 88 72" fill="none" aria-hidden="true">
        {/* Loop & flow notebook diagram */}
        <circle cx="46" cy="38" r="22" fill="#ddeae1" />
        <path
          d="M25 28h28a10 10 0 0 1 0 20H32"
          stroke="#1e201f"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path d="m37 43-6 5 6 5" stroke="#1e201f" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="15" y="21" width="14" height="14" rx="2" fill="#fcfaf4" stroke="#1e201f" strokeWidth="1.5" />
        <path d="M22 25v6m-3-3h6" stroke="#325d46" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M62 18h14m-7-7v14" stroke="#b3492f" strokeWidth="1.4" strokeLinecap="round" opacity="0.7" />
      </svg>
    );
  }
  return (
    <svg className="welcome-stage-vignette" viewBox="0 0 88 72" fill="none" aria-hidden="true">
      {/* Binary search interval halving print diagram */}
      <rect x="44" y="24" width="32" height="24" fill="#f3e3bd" />
      <rect x="12" y="24" width="64" height="24" stroke="#1e201f" strokeWidth="1.5" />
      <path d="M44 16v40M60 24v24M28 24v24" stroke="#1e201f" strokeWidth="1.2" strokeDasharray="2 3" />
      <path d="M44 13 48 19H40l4-6Z" fill="#b3492f" />
      <circle cx="60" cy="36" r="4" fill="#223b4c" />
      <path d="M12 58h64" stroke="#beb39f" strokeWidth="1.2" />
    </svg>
  );
}

/**
 * Hero Printed Bookplate (博物图鉴 / 藏书票插页) — flat risograph offset fills
 * with fine sumi-ink linework: open clothbound book, sprouting botanical branch,
 * vermilion ribbon bookmark, woodcut sun, and delicate engraved margins.
 */
export function HeroBookplateArtwork() {
  return (
    <svg className="welcome-art welcome-art--bookplate" viewBox="0 0 520 420" fill="none" aria-hidden="true">
      {/* Subtle archival plate ground & fine double-rule print frame */}
      <rect x="10" y="10" width="500" height="400" fill="#f1eadb" />
      <rect x="10" y="10" width="500" height="400" stroke="#c8bda7" strokeWidth="1.2" />
      <rect x="18" y="18" width="484" height="384" stroke="#ddd4c2" strokeWidth="0.9" />

      {/* Tiny botanical plate corner marks */}
      <path
        d="M26 32v-6h6M494 32v-6h-6M26 388v6h6M494 388v6h-6"
        stroke="#9f947e"
        strokeWidth="1.2"
        strokeLinecap="square"
      />

      {/* Soft risograph sky arch wash behind book */}
      <path
        d="M112 222c0-82 66.5-148 148-148s148 66 148 148v106H112V222Z"
        fill="#faf6ec"
      />

      {/* Woodcut morning sun (upper right, warm ochre risograph offset) */}
      <circle cx="388" cy="108" r="28" fill="#ebd088" />
      <circle cx="384" cy="105" r="26" stroke="#1e201f" strokeWidth="1.3" strokeDasharray="120 8" />
      <path
        d="M384 64v10m0 62v10M343 105h10m62 0h10M355 76l7 7m44 44 7 7M362 127l-7 7m58-58-7 7"
        stroke="#9a6c20"
        strokeWidth="1.5"
        strokeLinecap="round"
      />

      {/* Delicate ink margin sketches (question & code stamps) */}
      <g transform="translate(76 116) rotate(-7)">
        <rect x="4" y="4" width="48" height="48" rx="2" fill="#d9e4ec" />
        <rect width="48" height="48" rx="2" fill="#fcfaf4" stroke="#1e201f" strokeWidth="1.4" />
        <path d="m18 18-6 6 6 6m12-12 6 6-6 6m-4-14-4 16" stroke="#223b4c" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </g>

      <g transform="translate(404 226) rotate(5)">
        <rect x="4" y="4" width="44" height="44" rx="2" fill="#f3d8cf" />
        <rect width="44" height="44" rx="2" fill="#fcfaf4" stroke="#1e201f" strokeWidth="1.4" />
        <path d="M18 17c0-3.2 2.2-5 5-5s4.8 1.8 4.8 4.4c0 2.5-1.8 3.6-3.4 4.8-1 .8-1.4 1.5-1.4 3.2" stroke="#b3492f" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="23" cy="30.5" r="1.4" fill="#b3492f" />
      </g>

      {/* Open clothbound book — risograph offset color fill + clean ink lines */}
      <g>
        {/* Grounded horizontal hatching shadow */}
        <path
          d="M116 350h288M140 356h240M176 362h168"
          stroke="#c5baa4"
          strokeWidth="1.2"
          strokeLinecap="round"
        />

        {/* Linen indigo hardcover offset plate */}
        <path
          d="m106 246 154 38 152-46 5 84-156 50-156-42 1-84Z"
          fill="#355569"
        />
        <path
          d="m101 242 155 38 153-46 5 84-157 50-156-42v-84Z"
          stroke="#1e201f"
          strokeWidth="1.65"
          strokeLinejoin="round"
        />

        {/* Thick book page block */}
        <path
          d="m108 232 148 36 146-44v82l-146 46-148-38v-82Z"
          fill="#efe7d6"
          stroke="#1e201f"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* Left open curved page */}
        <path
          d="M112 224c58-18 112-4 144 30v88c-38-28-88-40-144-22v-96Z"
          fill="#fcfaf4"
          stroke="#1e201f"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        {/* Right open curved page */}
        <path
          d="M256 254c34-38 88-58 142-48v96c-56-8-106 10-142 40v-88Z"
          fill="#fcfaf4"
          stroke="#1e201f"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />

        {/* Printed lines & miniature woodcut notes on the open pages */}
        <path
          d="M134 246c32-5 60 2 94 18m-94 15c32-5 60 2 94 18m-94 15c26-4 50 1 78 13"
          stroke="#b8ae99"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <path
          d="M280 258c26-18 56-28 92-30m-92 20c26-18 56-28 92-30m-92 38c20-14 44-22 72-25"
          stroke="#b8ae99"
          strokeWidth="1.8"
          strokeLinecap="round"
        />

        {/* Vermilion silk bookmark ribbon */}
        <path
          d="m318 290 18-6v56l-9-6-9 10v-54Z"
          fill="#c4563b"
        />
        <path
          d="m315 288 18-6v56l-9-6-9 10v-54Z"
          stroke="#1e201f"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      </g>

      {/* Botanical sprout rising from centerfold — risograph sage fill + fine ink */}
      <g>
        <path d="M256 248V118" stroke="#1e201f" strokeWidth="1.75" strokeLinecap="round" />
        {/* Left leaf offset fill + ink line */}
        <path d="M258 202c-46 0-70-20-71-58 40-1 70 18 71 58Z" fill="#a8c3ae" />
        <path d="M255 198c-46 0-70-20-71-58 40-1 70 18 71 58Z" stroke="#1e201f" strokeWidth="1.6" strokeLinejoin="round" />
        {/* Right leaf offset fill + ink line */}
        <path d="M259 172c48 0 70-28 70-62-39 0-70 22-70 62Z" fill="#b8cfb9" />
        <path d="M257 168c48 0 70-28 70-62-39 0-70 22-70 62Z" stroke="#1e201f" strokeWidth="1.6" strokeLinejoin="round" />
        {/* Delicate leaf veins */}
        <path d="m198 153 56 44m3-30 56-45" stroke="#1e201f" strokeWidth="1.25" strokeLinecap="round" />
        {/* Small ochre bud */}
        <path d="M256 118c-6-9-4-19 0-24 4 5 6 15 0 24Z" fill="#e7c16c" stroke="#1e201f" strokeWidth="1.4" strokeLinejoin="round" />
      </g>

      {/* Quiet printer's decorative dots */}
      <circle cx="152" cy="84" r="3" fill="#223b4c" />
      <circle cx="94" cy="318" r="4" fill="#9ebda6" />
      <path d="M446 164h10m-5-5v10M82 220h8m-4-4v8" stroke="#9a6c20" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Login Page Printed Vignette — open notebook, pressed botanical sprig,
 * fountain pen nib, and gentle risograph ochre sun on uncoated book paper.
 */
export function LoginBookplateArtwork() {
  return (
    <svg className="welcome-art welcome-art--login-plate" viewBox="0 0 380 216" fill="none" aria-hidden="true">
      {/* Subtle plate border matching warm paper */}
      <rect x="4" y="4" width="372" height="208" fill="#f1eadb" stroke="#d3c9b6" strokeWidth="1.1" />
      <rect x="11" y="11" width="358" height="194" stroke="#e2dac9" strokeWidth="0.8" />

      {/* Warm offset ochre half-sun behind notebook */}
      <circle cx="272" cy="68" r="32" fill="#ecd290" />
      <path d="M272 24v8m-34 36h-8m76 0h-8m-48-26 5 5m42 0-5 5" stroke="#9a6c20" strokeWidth="1.3" strokeLinecap="round" />

      {/* Open notebook resting flat */}
      <path d="M72 178h236" stroke="#c5baa4" strokeWidth="1.1" strokeLinecap="round" />
      <path d="m84 112 106 20 106-20v56l-106 22-106-22v-56Z" fill="#355569" stroke="#1e201f" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M90 102c36-10 72-2 100 18v58c-30-16-66-22-100-14v-62Z" fill="#fcfaf4" stroke="#1e201f" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M190 120c28-20 64-28 100-18v62c-34-8-70-2-100 14v-58Z" fill="#fcfaf4" stroke="#1e201f" strokeWidth="1.5" strokeLinejoin="round" />

      {/* Notebook ruled lines */}
      <path
        d="M108 118c22-3 44 1 68 11m-68 12c22-3 44 1 68 11m30-23c24-10 46-14 68-11m-68 23c24-10 46-14 68-11"
        stroke="#bfb5a0"
        strokeWidth="1.5"
        strokeLinecap="round"
      />

      {/* Vermilion silk ribbon */}
      <path d="m232 146 13-3v34l-6.5-4-6.5 7v-34Z" fill="#c4563b" stroke="#1e201f" strokeWidth="1.25" strokeLinejoin="round" />

      {/* Pressed sprout rising gently */}
      <path d="M190 116V56" stroke="#1e201f" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M192 94c-26 0-40-11-41-32 23 0 40 10 41 32Z" fill="#a8c3ae" stroke="#1e201f" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M191 80c27 0 40-15 40-34-22 0-40 12-40 34Z" fill="#c4d6c2" stroke="#1e201f" strokeWidth="1.4" strokeLinejoin="round" />
      <circle cx="102" cy="60" r="3" fill="#223b4c" />
      <path d="M118 46h8m-4-4v8" stroke="#b3492f" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Closing CTA Hardcover Ex-Libris Stamp — refined gilt-line open book and
 * laurel sprout embossed onto deep linen-indigo book cloth.
 */
export function CtaExLibrisArtwork() {
  return (
    <svg className="welcome-art welcome-art--exlibris" viewBox="0 0 260 220" fill="none" aria-hidden="true">
      <rect x="24" y="14" width="212" height="192" stroke="#e4d2aa" strokeOpacity="0.45" strokeWidth="1" />
      <rect x="31" y="21" width="198" height="178" stroke="#e4d2aa" strokeOpacity="0.24" strokeWidth="0.8" />

      {/* Gilt sun arcs */}
      <circle cx="130" cy="86" r="36" stroke="#e4d2aa" strokeOpacity="0.35" strokeWidth="1" strokeDasharray="3 5" />
      <path d="M130 34v10m-42 42h-10m104 0h-10m-70-29 7 7m56 0-7 7" stroke="#e7c16c" strokeOpacity="0.7" strokeWidth="1.2" strokeLinecap="round" />

      {/* Gilt engraved open book */}
      <path
        d="M62 118c26-8 50-2 68 14 18-16 42-22 68-14v42c-26-8-50-2-68 14-18-16-42-22-68-14v-42Z"
        stroke="#f3e6c8"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path d="M130 132v42" stroke="#f3e6c8" strokeWidth="1.4" />
      <path
        d="M76 132c16-3 30 0 42 7m-42 11c16-3 30 0 42 7m24-18c12-7 26-10 42-7m-42 18c12-7 26-10 42-7"
        stroke="#e4d2aa"
        strokeOpacity="0.55"
        strokeWidth="1.2"
        strokeLinecap="round"
      />

      {/* Rising gilt sprout */}
      <path d="M130 128V74" stroke="#f3e6c8" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M130 108c-20 0-30-9-31-24 18 0 30 8 31 24Z" stroke="#e7c16c" strokeWidth="1.35" strokeLinejoin="round" />
      <path d="M130 96c20 0 30-11 30-25-17 0-30 9-30 25Z" stroke="#e7c16c" strokeWidth="1.35" strokeLinejoin="round" />
      <circle cx="130" cy="63" r="3" fill="#e7c16c" />
    </svg>
  );
}

export const ExplorationArtwork = HeroBookplateArtwork;
