export function BlackjackBanner() {
  return (
    <div className="bjwrap">
      <div className="rays" />
      <div className="bjtxt dsp">BLACKJACK!</div>
      <div className="bjsub dsp">3 pour 2 !</div>
    </div>
  );
}

export function LevelUpOverlay({ level }: { level: number }) {
  return (
    <div className="lvl-ov">
      <div className="rg" />
      <div className="rg" />
      <div className="rg" />
      <div className="lv dsp stroke">NIVEAU {level} !</div>
    </div>
  );
}

/** Shown to a player who cannot cover the minimum bet: they watch the rest of the table from the stands. */
export function BrokeOverlay() {
  return (
    <div
      className="broke-ov"
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: 330,
        zIndex: 20,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 10,
        pointerEvents: "none",
      }}
    >
      <div className="sad" style={{ position: "relative", width: 120, height: 120 }}>
        <svg width="120" height="120" viewBox="0 0 120 120" aria-label="Jeton triste">
          <circle cx="60" cy="60" r="54" fill="#d6c8ff" stroke="#170b38" strokeWidth="6" />
          <circle cx="60" cy="60" r="44" fill="none" stroke="#9a86e0" strokeWidth="8" strokeDasharray="12 10" />
          <circle cx="60" cy="60" r="34" fill="#ece6ff" stroke="#170b38" strokeWidth="4" />
          <ellipse cx="48" cy="56" rx="5" ry="7" fill="#170b38" />
          <ellipse cx="72" cy="56" rx="5" ry="7" fill="#170b38" />
          <path d="M44 46l12 4M76 46l-12 4" stroke="#170b38" strokeWidth="4" strokeLinecap="round" />
          <path d="M48 80Q60 70 72 80" fill="none" stroke="#170b38" strokeWidth="4.5" strokeLinecap="round" />
        </svg>
        <svg
          className="tear"
          style={{ position: "absolute", left: 30, top: 68 }}
          width="16"
          height="22"
          viewBox="0 0 16 22"
          aria-hidden="true"
        >
          <path d="M8 1Q15 11 13 15a6 6 0 0 1-10 0Q1 11 8 1Z" fill="#3fd8ff" stroke="#170b38" strokeWidth="2.5" />
        </svg>
      </div>
      <div className="dsp stroke" style={{ fontSize: 54, lineHeight: 1 }}>
        Plus un jeton !
      </div>
      <div style={{ fontSize: 20, color: "var(--muted)" }}>Tu regardes la suite depuis la tribune.</div>
    </div>
  );
}

export function Shoe({ shake }: { shake: number }) {
  return (
    <div className={`shoe sh${shake % 2}`}>
      <svg width="110" height="96" viewBox="0 0 110 96" aria-hidden="true">
        <rect x="6" y="30" width="98" height="60" rx="14" fill="#8b4dff" stroke="#170b38" strokeWidth="4" />
        <rect x="6" y="30" width="98" height="16" rx="8" fill="#b79bff" opacity=".5" />
        <rect x="18" y="14" width="64" height="30" rx="6" fill="#ff4f8b" stroke="#170b38" strokeWidth="4" transform="rotate(-6 50 30)" />
        <rect x="26" y="8" width="64" height="30" rx="6" fill="#fffdf5" stroke="#170b38" strokeWidth="4" transform="rotate(4 58 22)" />
        <circle cx="82" cy="68" r="10" fill="#ffcf3f" stroke="#170b38" strokeWidth="3.5" />
      </svg>
    </div>
  );
}
