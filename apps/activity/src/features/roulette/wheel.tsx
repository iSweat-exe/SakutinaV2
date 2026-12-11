import { POCKET_DEG, TONE_COLORS, WHEEL_BG, WHEEL_ORDER, toneOf } from "./rules.ts";

type Angles = Readonly<{ wheel: number; ball: number; seconds: number }>;

const EASE = "cubic-bezier(.2,.6,.15,1)";

export function Wheel({ angles, result, round, landed }: { angles: Angles; result: number | null; round: number; landed: boolean }) {
  const tone = result === null ? "g" : toneOf(result);

  return (
    <div style={{ position: "absolute", left: 24, top: 84, width: 400, height: 400 }}>
      <div className="rail" />
      <div
        className="disc"
        style={{
          background: WHEEL_BG,
          transform: `rotate(${angles.wheel.toFixed(2)}deg)`,
          transition: `transform ${angles.seconds}s ${EASE}`,
        }}
      >
        <div className="dv" />
        {WHEEL_ORDER.map((n, i) => (
          <span key={n} className="nl" style={{ transform: `rotate(${((i + 0.5) * POCKET_DEG).toFixed(3)}deg) translateY(-138px)` }}>
            {n}
          </span>
        ))}
        <div className="rcone" />
      </div>
      <div
        className="ballc"
        style={{ transform: `rotate(${angles.ball.toFixed(2)}deg)`, transition: `transform ${angles.seconds}s ${EASE}` }}
      >
        <i key={landed ? round : "rolling"} className={`ball${landed ? " bd0" : ""}`} />
      </div>
      <div className="hub" style={{ background: result === null ? "#170b38" : { ...TONE_COLORS, b: "#1b1238" }[tone] }}>
        {result !== null ? (
          <span className="hnum" key={round}>
            {result}
          </span>
        ) : (
          <svg width="54" height="54" viewBox="0 0 46 46" aria-hidden="true">
            <path
              d="M23 4l5.500 12 13 1.300-9.800 8.600 2.900 12.800L23 32l-11.600 6.700 2.900-12.800L4.500 17.300 17.500 16z"
              fill="#ffcf3f"
              stroke="#170b38"
              strokeWidth="3"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </div>
    </div>
  );
}
