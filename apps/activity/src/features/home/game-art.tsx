import type { GameCard } from "./games.ts";

export function GameArt({ kind }: { kind: GameCard["art"] }) {
  switch (kind) {
    case "bj":
      return (
        <div style={{ position: "relative", width: 200, height: 160, display: "grid", placeItems: "center" }}>
          <div className="pc l">
            <b>A</b>
            <span>♠</span>
          </div>
          <div className="pc r">
            <b>K</b>
            <span>♥</span>
          </div>
        </div>
      );
    case "roul":
      return <div className="wheel" />;
    case "slot":
      return (
        <div className="reels">
          <div className="reel">7</div>
          <div className="reel">7</div>
          <div className="reel" style={{ color: "#170b38" }}>
            ★
          </div>
        </div>
      );
    case "poker":
      return (
        <div style={{ position: "relative", width: 170, height: 150 }}>
          {[
            { left: 10, top: 56, c: "#8b4dff" },
            { left: 64, top: 18, c: "#ff4f8b" },
            { left: 46, top: 62, c: "#ffcf3f" },
          ].map((chip) => (
            <span
              key={chip.c}
              className="chipd"
              style={{
                position: "absolute",
                left: chip.left,
                top: chip.top,
                width: 88,
                height: 88,
                background: `repeating-conic-gradient(#fff 0 15deg,${chip.c} 15deg 30deg)`,
              }}
            >
              <i style={{ background: chip.c }} />
            </span>
          ))}
        </div>
      );
    case "snake":
      return (
        <svg width="200" height="160" viewBox="0 0 200 160" aria-hidden="true">
          <g stroke="#170b38" strokeWidth="4" strokeLinejoin="round">
            {[
              [14, 30, "#e05a9c"],
              [42, 30, "#ff7eb6"],
              [70, 30, "#e05a9c"],
              [70, 58, "#ff7eb6"],
              [98, 58, "#e05a9c"],
            ].map(([x, y, fill]) => (
              <rect key={`${x}-${y}`} x={x} y={y} width="28" height="28" rx="9" fill={fill as string} />
            ))}
            <rect x="126" y="58" width="30" height="28" rx="11" fill="#ff7eb6" />
            {[
              [172, 100, "#2fb6dc"],
              [144, 100, "#3fd8ff"],
              [116, 100, "#2fb6dc"],
            ].map(([x, y, fill]) => (
              <rect key={`${x}-${y}`} x={x} y={y} width="28" height="28" rx="9" fill={fill as string} />
            ))}
            <rect x="88" y="100" width="28" height="28" rx="11" fill="#3fd8ff" />
          </g>
          <g fill="#fff" stroke="#170b38" strokeWidth="2.5">
            <circle cx="147" cy="66" r="4.5" />
            <circle cx="147" cy="78" r="4.5" />
            <circle cx="95" cy="108" r="4.5" />
            <circle cx="95" cy="120" r="4.5" />
          </g>
          <circle cx="168" cy="46" r="12" fill="#ff3b5c" stroke="#170b38" strokeWidth="4" />
          <path d="M168 34c0-6 4-9 8-9 0 5-3 8-8 9z" fill="#3be07a" stroke="#170b38" strokeWidth="3" strokeLinejoin="round" />
        </svg>
      );
    case "dice":
      return (
        <div style={{ position: "relative", width: 180, height: 150 }}>
          <div className="die" style={{ left: 8, top: 30, transform: "rotate(-14deg)" }} />
          <div className="die d5" style={{ left: 88, top: 44, transform: "rotate(12deg)" }} />
        </div>
      );
  }
}
