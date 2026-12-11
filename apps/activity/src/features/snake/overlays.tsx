import type { SnakeView } from "@sakutina/activity-protocol";
import { outline } from "@/shared/ui/outline.ts";

/** A line of big outlined text under the top bar. */
export function Notice({ children }: { children: string }) {
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: 104, textAlign: "center", zIndex: 25 }}>
      <span className="dsp" style={{ fontSize: 26, ...outline(7) }}>
        {children}
      </span>
    </div>
  );
}

export function Countdown({ count }: { count: number }) {
  return (
    <div className="sn-ov" style={{ pointerEvents: "none" }}>
      <div key={count} className={`sn-cdn sn-cd${count % 2}`}>
        {count > 0 ? count : "GO !"}
      </div>
    </div>
  );
}

export function RoundEnd({ result, winnerName }: { result: NonNullable<SnakeView["roundResult"]>; winnerName: string }) {
  return (
    <div className="sn-ov" style={{ pointerEvents: "none", background: "rgba(14,7,38,.45)", borderRadius: 24 }}>
      <div>
        <div className="sn-banner">{result.winner ? `${winnerName} remporte la manche` : "Égalité"}</div>
        <div className="sn-sub2">
          {result.winner ? (result.reason === "last" ? "Dernier en vie" : "Le plus long à la fin du temps") : "Personne ne marque"}
        </div>
      </div>
    </div>
  );
}
