import type { ReactNode } from "react";
import type { Book } from "./types";
import { COVER_COUNT, resolveCoverIndex } from "./cover";

/** 梅花（国风封面用）：五瓣粉花 + 金蕊。 */
function Plum({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      {[0, 72, 144, 216, 288].map((a) => {
        const r = (a * Math.PI) / 180;
        return (
          <circle
            key={a}
            cx={Math.cos(r) * 4.4}
            cy={Math.sin(r) * 4.4}
            r="3.5"
            fill="#f4a9bb"
            stroke="#13141b"
            strokeWidth="1.4"
          />
        );
      })}
      <circle r="1.9" fill="#e9b44c" />
    </g>
  );
}

/**
 * 十款书架封面，统一「深色底 + 米色月光 + 墨色剪影 + 粗描边」语言，
 * 在 104×132 的小尺寸下仍保持主体可辨。序号与 src/cover.ts 的封面库一一对应。
 */
const ART: ReactNode[] = [
  // 0 · 城市归途（原封面一）
  <g key="city">
    <circle cx="68" cy="61" r="39" fill="#ffebc5" />
    <g fill="#13141b">
      <path d="M0 40h10v20h5V28h8v45h8V58h7v30h41V65h12V37h11v18h18v97H0Z" />
      <path fill="#ead4ae" d="M49 105h22l39 47H5Z" />
      <path d="M42 110V75q18-10 36 0v35z" />
      <path
        fill="#fcd994"
        d="M47 79h26v12H47zm0 20h5v4h-5zm21 0h5v4h-5z"
      />
      <path d="M58 110h4l22 42H32Z" />
    </g>
  </g>,

  // 1 · 灯塔以北（原封面二）
  <g key="lighthouse">
    <circle cx="64" cy="60" r="42" fill="#ffebc5" />
    <path fill="#ffefbe" d="M72 55L0 39V10Z" />
    <path fill="#13141b" d="M57 115l7-57h13l6 57zM60 58V44l10-9 11 9v14Z" />
    <path fill="#ffdf76" d="M64 46h13v9H64Z" />
    <path fill="#13141b" d="M0 133l42-22 5-11 38-9 35 25v36H0Z" />
    <path
      stroke="#ffffff"
      strokeWidth="3"
      strokeLinecap="round"
      d="M0 110h28m-21 6h19m68 12h26m-16 5h16"
    />
  </g>,

  // 2 · 山鬼借春（原封面三）
  <g key="mountain-spring">
    <path
      fill="#13141b"
      opacity=".55"
      d="M0 125l30-54 15 18 23-38 28 41 24-19v79H0"
    />
    <path
      fill="#13141b"
      d="M0 90l64 39 56-46v69H0Z M42 87h44v5H42zm5 9h34v3H47zm5-7h4v33h-4zm20 0h4v33h-4z"
    />
    <path
      stroke="#151719"
      strokeWidth="4"
      fill="none"
      d="M0 60L30 32l50-16M25 36L24 0"
    />
    {Array.from({ length: 26 }, (_, i) => (
      <circle
        key={i}
        cx={(i * 19) % 88}
        cy={(i * 29) % 40}
        r={(i % 6) + 1}
        fill="#ecadb0"
      />
    ))}
  </g>,

  // 3 · 岔路牌（新书四：选择与分支）
  <g key="fork-sign">
    <circle cx="60" cy="52" r="36" fill="#ffebc5" />
    <path
      fill="#e9b44c"
      d="M22 28l2.2 5.2L29.5 35.4l-5.3 2.2L22 43l-2.2-5.4-5.3-2.2 5.3-2.2z"
    />
    <path
      fill="#fff8e7"
      d="M98 24l1.7 4 4 1.7-4 1.7-1.7 4-1.7-4-4-1.7 4-1.7z"
    />
    <path fill="#13141b" d="M0 128q60-16 120 0v24H0Z" />
    <path
      d="M60 132V104M60 108L44 94M60 108l18-14"
      fill="none"
      stroke="#cbb489"
      strokeWidth="9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path d="M60 112V52" stroke="#13141b" strokeWidth="7" strokeLinecap="round" />
    <path
      d="M60 60H34l-8-9 8-9h26z"
      fill="#e9b44c"
      stroke="#13141b"
      strokeWidth="4.5"
      strokeLinejoin="round"
    />
    <path
      d="M60 84h26l8-9-8-9H60z"
      fill="#fff8e7"
      stroke="#13141b"
      strokeWidth="4.5"
      strokeLinejoin="round"
    />
    <path
      d="M36 51h14M70 75h14"
      stroke="#13141b"
      strokeWidth="3.4"
      strokeLinecap="round"
      opacity=".65"
    />
  </g>,

  // 4 · 纸船星河（新书五：远航与幻想）
  <g key="paper-boat">
    <circle cx="84" cy="42" r="25" fill="#ffebc5" />
    <circle cx="24" cy="30" r="2.6" fill="#fff8e7" />
    <circle cx="40" cy="18" r="2" fill="#e9b44c" />
    <path
      fill="#e9b44c"
      d="M30 56l1.6 3.8 3.8 1.6-3.8 1.6L30 67l-1.6-4-3.8-1.6 3.8-1.6z"
    />
    <circle cx="104" cy="86" r="2.4" fill="#fff8e7" />
    <path
      d="M-8 122C26 100 42 74 78 50"
      fill="none"
      stroke="#13141b"
      strokeWidth="13"
      strokeLinecap="round"
    />
    <path
      d="M-8 122C26 100 42 74 78 50"
      fill="none"
      stroke="#ffe9b8"
      strokeWidth="7.5"
      strokeLinecap="round"
    />
    <path
      d="M22 106h40l-8 13H30z"
      fill="#ed0936"
      stroke="#13141b"
      strokeWidth="4"
      strokeLinejoin="round"
    />
    <path
      d="M42 104V80l16 22z"
      fill="#fff8e7"
      stroke="#13141b"
      strokeWidth="3.6"
      strokeLinejoin="round"
    />
    <path
      d="M42 80l-9 14h9z"
      fill="#e9b44c"
      stroke="#13141b"
      strokeWidth="3"
      strokeLinejoin="round"
    />
    <path
      d="M4 136q8-6 16 0t16 0 16 0 16 0 16 0 16 0 16 0"
      fill="none"
      stroke="#fff8e7"
      strokeWidth="3.4"
      strokeLinecap="round"
      opacity=".5"
    />
  </g>,

  // 5 · 红灯照夜（新书六：国风志怪）
  <g key="lantern">
    <circle cx="60" cy="60" r="42" fill="#ffebc5" />
    <path
      d="M-6 26Q26 12 50 26T126 20"
      fill="none"
      stroke="#13141b"
      strokeWidth="5"
      strokeLinecap="round"
    />
    <path
      d="M30 21l-8-12M74 23l10-13"
      stroke="#13141b"
      strokeWidth="3.6"
      strokeLinecap="round"
    />
    <Plum x={20} y={8} s={1} />
    <Plum x={86} y={8} s={0.9} />
    <Plum x={42} y={19} s={0.75} />
    <path d="M60 24v22" stroke="#13141b" strokeWidth="3.4" />
    <rect
      x="48"
      y="44"
      width="24"
      height="8"
      rx="2.5"
      fill="#e9b44c"
      stroke="#13141b"
      strokeWidth="3.6"
    />
    <ellipse
      cx="60"
      cy="74"
      rx="21"
      ry="25"
      fill="#ed0936"
      stroke="#13141b"
      strokeWidth="5"
    />
    <rect
      x="48"
      y="97"
      width="24"
      height="8"
      rx="2.5"
      fill="#e9b44c"
      stroke="#13141b"
      strokeWidth="3.6"
    />
    <path
      d="M60 50v48M47 60q13 7 26 0M47 88q13-7 26 0"
      fill="none"
      stroke="#8f0d29"
      strokeWidth="2.6"
    />
    <path d="M60 105v15" stroke="#e9b44c" strokeWidth="4.5" strokeLinecap="round" />
    <circle cx="60" cy="123" r="3.4" fill="#e9b44c" stroke="#13141b" strokeWidth="2.4" />
    <path
      d="M55 127l5 12 5-12"
      fill="#ed0936"
      stroke="#13141b"
      strokeWidth="3"
      strokeLinejoin="round"
    />
  </g>,

  // 6 · 古堡月影（新书七：悬疑惊悚）
  <g key="castle">
    <circle cx="62" cy="50" r="36" fill="#ffebc5" />
    <path d="M24 30q5-7 10 0q5-7 10 0q-5-2-10 5q-5-7-10-5z" fill="#13141b" />
    <path d="M88 24q4-5 8 0q4-5 8 0q-4-1-8 4q-4-5-8-4z" fill="#13141b" />
    <path
      fill="#13141b"
      d="M16 152V98h10V84l8-13 8 13v14h8V76l10-17 10 17v22h8V86l8-13 8 13v12h10v54z"
    />
    <rect x="55" y="82" width="10" height="16" rx="5" fill="#ffd76a" />
    <rect x="27" y="104" width="7" height="10" rx="3" fill="#ffd76a" />
    <rect x="86" y="104" width="7" height="10" rx="3" fill="#ffd76a" />
    <rect x="56" y="112" width="8" height="12" rx="4" fill="#ffb84d" />
    <path
      d="M0 142h120v10H0z"
      fill="#0c0d12"
    />
  </g>,

  // 7 · 星球漫游（新书八：科幻）
  <g key="planet">
    <circle cx="18" cy="24" r="2.4" fill="#fff8e7" />
    <circle cx="100" cy="20" r="2" fill="#e9b44c" />
    <circle cx="106" cy="60" r="2.6" fill="#fff8e7" />
    <circle cx="14" cy="70" r="2" fill="#e9b44c" />
    <circle cx="30" cy="128" r="2.2" fill="#fff8e7" />
    <circle cx="96" cy="130" r="2.6" fill="#e9b44c" />
    <circle cx="95" cy="38" r="8" fill="#ed0936" stroke="#13141b" strokeWidth="4" />
    <ellipse
      cx="60"
      cy="82"
      rx="52"
      ry="15"
      transform="rotate(-18 60 82)"
      fill="none"
      stroke="#13141b"
      strokeWidth="11"
    />
    <ellipse
      cx="60"
      cy="82"
      rx="52"
      ry="15"
      transform="rotate(-18 60 82)"
      fill="none"
      stroke="#f3e2b8"
      strokeWidth="6"
    />
    <circle cx="60" cy="80" r="30" fill="#e9b44c" stroke="#13141b" strokeWidth="6" />
    <path
      d="M33 72q27 11 54 0M32 87q28 12 56 0"
      fill="none"
      stroke="#b5792a"
      strokeWidth="4"
      strokeLinecap="round"
    />
  </g>,

  // 8 · 书山有路（新书九：学习/成长）
  <g key="book-mountain">
    <circle cx="60" cy="46" r="30" fill="#ffebc5" />
    <path
      fill="#e9b44c"
      d="M28 28l1.8 4.2L34 34l-4.2 1.8L28 40l-1.8-4.2L22 34l4.2-1.8z"
    />
    <path d="M60 86V44" stroke="#13141b" strokeWidth="5" strokeLinecap="round" />
    <path
      d="M60 46l26 8-26 9z"
      fill="#ed0936"
      stroke="#13141b"
      strokeWidth="4"
      strokeLinejoin="round"
    />
    <rect
      x="12"
      y="124"
      width="96"
      height="20"
      rx="7"
      fill="#ed0936"
      stroke="#13141b"
      strokeWidth="5"
    />
    <path
      d="M24 131h20M24 138h14"
      stroke="#fff8e7"
      strokeWidth="3.4"
      strokeLinecap="round"
      opacity=".8"
    />
    <rect
      x="22"
      y="104"
      width="76"
      height="19"
      rx="7"
      fill="#fff8e7"
      stroke="#13141b"
      strokeWidth="5"
    />
    <path
      d="M34 111h18M34 118h12"
      stroke="#13141b"
      strokeWidth="3.2"
      strokeLinecap="round"
      opacity=".55"
    />
    <rect
      x="32"
      y="84"
      width="56"
      height="19"
      rx="7"
      fill="#247c99"
      stroke="#13141b"
      strokeWidth="5"
    />
    <path
      d="M43 91h14M43 98h9"
      stroke="#fff8e7"
      strokeWidth="3"
      strokeLinecap="round"
      opacity=".8"
    />
    <path d="M0 146h120v6H0z" fill="#13141b" />
  </g>,

  // 9 · 窗月来信（新书十：书信/治愈）
  <g key="window-letter">
    <rect
      x="22"
      y="22"
      width="76"
      height="82"
      rx="7"
      fill="#ffebc5"
      stroke="#13141b"
      strokeWidth="7"
    />
    <circle cx="74" cy="42" r="12" fill="#fff8e7" />
    <circle cx="69.5" cy="38.5" r="10" fill="#ffebc5" />
    <path
      fill="#e9b44c"
      d="M38 38l1.5 3.5L43 43l-3.5 1.5L38 48l-1.5-3.5L33 43l3.5-1.5z"
    />
    <path d="M60 22v82M22 62h76" stroke="#13141b" strokeWidth="5" />
    <rect
      x="14"
      y="102"
      width="92"
      height="10"
      rx="4"
      fill="#e9b44c"
      stroke="#13141b"
      strokeWidth="5"
    />
    <rect
      x="26"
      y="120"
      width="68"
      height="22"
      rx="4"
      fill="#fff8e7"
      stroke="#13141b"
      strokeWidth="4.5"
    />
    <path
      d="M27 122l33 13 33-13"
      fill="none"
      stroke="#13141b"
      strokeWidth="3.4"
      strokeLinejoin="round"
    />
    <g transform="rotate(14 98 122)">
      <rect
        x="90"
        y="112"
        width="16"
        height="20"
        rx="2.5"
        fill="#fff8e7"
        stroke="#13141b"
        strokeWidth="3.4"
      />
      <path
        d="M94 119h8M94 124h6"
        stroke="#13141b"
        strokeWidth="2.2"
        strokeLinecap="round"
        opacity=".55"
      />
    </g>
  </g>,
];

export function BookCover({ b, index }: { b: Book; index?: number }) {
  const n = resolveCoverIndex(b, index);
  return (
    <svg
      viewBox="0 0 120 152"
      className="cover"
      aria-hidden="true"
      focusable="false"
    >
      <rect width="120" height="152" fill={`var(--cover-${(n % COVER_COUNT) + 1})`} />
      {ART[n]}
      <path stroke="#ffffff66" fill="none" d="M6 6h108v140H6z" />
    </svg>
  );
}
