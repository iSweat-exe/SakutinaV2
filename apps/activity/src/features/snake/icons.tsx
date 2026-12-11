import type { SnakeItemKind } from "@sakutina/activity-protocol";

export function ItemIcon({ kind }: { kind: SnakeItemKind }) {
  return (
    <svg className="sn-ico" viewBox="0 0 24 24" aria-hidden="true">
      <use href={`#ic-${kind}`} />
    </svg>
  );
}

/** The icons, defined once and referenced by `ItemIcon`. */
export function IconSprites() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
      <defs>
        <symbol id="ic-speed" viewBox="0 0 24 24">
          <polygon points="13,2 5,13 11,13 9,22 19,10 13,10" fill="#fff" stroke="#170b38" strokeWidth="2.2" strokeLinejoin="round" />
        </symbol>
        <symbol id="ic-grow" viewBox="0 0 24 24">
          <path d="M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z" fill="#fff" stroke="#170b38" strokeWidth="2.2" strokeLinejoin="round" />
        </symbol>
        <symbol id="ic-shrink" viewBox="0 0 24 24">
          <path d="M4 9.5h16v5H4z" fill="#fff" stroke="#170b38" strokeWidth="2.2" strokeLinejoin="round" />
        </symbol>
        <symbol id="ic-slow" viewBox="0 0 24 24">
          <polygon points="6,3 18,3 13,12 18,21 6,21 11,12" fill="#fff" stroke="#170b38" strokeWidth="2.2" strokeLinejoin="round" />
        </symbol>
        <symbol id="ic-inv" viewBox="0 0 24 24">
          <path
            d="M3 8h14M13 4l4 4-4 4M21 16H7M11 12l-4 4 4 4"
            fill="none"
            stroke="#170b38"
            strokeWidth="4.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M3 8h14M13 4l4 4-4 4M21 16H7M11 12l-4 4 4 4"
            fill="none"
            stroke="#fff"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </symbol>
        <symbol id="ic-food" viewBox="0 0 24 24">
          <circle cx="12" cy="14" r="8" fill="#ff3b5c" stroke="#170b38" strokeWidth="2.5" />
          <path d="M12 6C12 3 14 2 16 2 16 5 14 6 12 6Z" fill="#3be07a" stroke="#170b38" strokeWidth="2" strokeLinejoin="round" />
          <circle cx="9" cy="11.5" r="1.8" fill="#fff" opacity=".85" />
        </symbol>
      </defs>
    </svg>
  );
}
