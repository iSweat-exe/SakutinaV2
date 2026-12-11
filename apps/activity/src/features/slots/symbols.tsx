import type { SlotSymbol } from "@sakutina/activity-protocol";

export function Sym({ id, size }: { id: SlotSymbol; size: number }) {
  switch (id) {
    case "cherry":
      return (
        <svg width={size} height={size} viewBox="0 0 100 100" aria-label="Cerises">
          <path d="M50 12 Q40 40 30 66 M50 12 Q62 38 70 64" fill="none" stroke="#2a9d3a" strokeWidth="6" strokeLinecap="round" />
          <path d="M50 12 Q68 4 82 16 Q66 26 50 12Z" fill="#3be07a" stroke="#170b38" strokeWidth="4" strokeLinejoin="round" />
          <circle cx="30" cy="70" r="20" fill="#ff3b5c" stroke="#170b38" strokeWidth="5" />
          <circle cx="70" cy="68" r="20" fill="#ff3b5c" stroke="#170b38" strokeWidth="5" />
          <circle cx="23" cy="63" r="5" fill="#fff" opacity=".85" />
          <circle cx="63" cy="61" r="5" fill="#fff" opacity=".85" />
        </svg>
      );
    case "lemon":
      return (
        <svg width={size} height={size} viewBox="0 0 100 100" aria-label="Citron">
          <ellipse cx="50" cy="54" rx="38" ry="28" fill="#ffe15c" stroke="#170b38" strokeWidth="5" transform="rotate(-20 50 54)" />
          <circle cx="17" cy="68" r="7" fill="#ffe15c" stroke="#170b38" strokeWidth="4" />
          <circle cx="83" cy="40" r="7" fill="#ffe15c" stroke="#170b38" strokeWidth="4" />
          <path d="M30 44Q42 32 58 34" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".8" />
          <path d="M52 24 Q66 10 80 16 Q70 30 52 24Z" fill="#3be07a" stroke="#170b38" strokeWidth="4" strokeLinejoin="round" />
        </svg>
      );
    case "plum":
      return (
        <svg width={size} height={size} viewBox="0 0 100 100" aria-label="Prune">
          <path d="M50 22 Q50 10 58 6" fill="none" stroke="#170b38" strokeWidth="5" strokeLinecap="round" />
          <circle cx="50" cy="58" r="34" fill="#8b4dff" stroke="#170b38" strokeWidth="5" />
          <path d="M50 26 Q42 58 50 90" fill="none" stroke="#5a2fc4" strokeWidth="4" strokeLinecap="round" />
          <path d="M52 20 Q68 8 82 16 Q72 32 52 20Z" fill="#3be07a" stroke="#170b38" strokeWidth="4" strokeLinejoin="round" />
          <circle cx="34" cy="46" r="6" fill="#fff" opacity=".7" />
        </svg>
      );
    case "bell":
      return (
        <svg width={size} height={size} viewBox="0 0 100 100" aria-label="Cloche">
          <path
            d="M50 14 C30 14 26 34 26 52 C26 66 18 70 14 78 L86 78 C82 70 74 66 74 52 C74 34 70 14 50 14Z"
            fill="#ffcf3f"
            stroke="#170b38"
            strokeWidth="5"
            strokeLinejoin="round"
          />
          <circle cx="50" cy="86" r="9" fill="#ff4f8b" stroke="#170b38" strokeWidth="4.5" />
          <circle cx="50" cy="12" r="6" fill="#ffcf3f" stroke="#170b38" strokeWidth="4" />
          <path d="M36 30 Q34 44 36 56" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".8" />
        </svg>
      );
    case "seven":
      return (
        <svg width={size} height={size} viewBox="0 0 100 100" aria-label="Sept">
          <text
            x="50"
            y="82"
            textAnchor="middle"
            fontFamily="Lilita One,sans-serif"
            fontSize="96"
            fill="#ff3b5c"
            stroke="#170b38"
            strokeWidth="12"
            paintOrder="stroke"
          >
            7
          </text>
          <path d="M26 30 H70" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".7" />
        </svg>
      );
  }
}
