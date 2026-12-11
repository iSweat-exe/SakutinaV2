import { fmt } from "@/shared/lib/format.ts";
import type { useRaise } from "./use-raise.ts";

type Raise = ReturnType<typeof useRaise>;

type Props = Readonly<{
  hint: string;
  myTurn: boolean;
  progress: number;
  urgent: boolean;
  waiting: string;
  toCall: number;
  stack: number;
  currentBet: number;
  raise: Raise;
  bigBlind: number;
  leaveText: string;
  onLeave: () => void;
  onFold: () => void;
  onCall: () => void;
  onRaise: () => void;
}>;

/** The bottom bar: your hand, the clock, and Coucher / Suivre / Relancer with the amount of the raise. */
export function ActionBar({
  hint,
  myTurn,
  progress,
  urgent,
  waiting,
  toCall,
  stack,
  currentBet,
  raise,
  bigBlind,
  leaveText,
  onLeave,
  onFold,
  onCall,
  onRaise,
}: Props) {
  const raiseOff = !myTurn || raise.range === null;
  const callText = !myTurn ? "SUIVRE" : toCall <= 0 ? "CHECKER" : toCall >= stack ? `SUIVRE ALL-IN ${fmt(stack)}` : `SUIVRE ${fmt(toCall)}`;
  const raiseText = raise.allIn
    ? `ALL-IN ${fmt(raise.amount)}`
    : currentBet === 0
      ? `MISER ${fmt(raise.amount)}`
      : `RELANCER À ${fmt(raise.amount)}`;

  return (
    <div className="pk-bar">
      <div style={{ position: "absolute", left: 0, top: 0, display: "flex", flexDirection: "column", gap: 12, width: 330 }}>
        <div className="pk-hint">{hint}</div>
        {myTurn && (
          <div className={`pk-tm${urgent ? " low" : ""}`}>
            <i style={{ width: `${progress}%` }} />
          </div>
        )}
        {waiting && (
          <div className="dsp" style={{ fontSize: 18, color: "var(--muted)" }}>
            {waiting}
          </div>
        )}
        {leaveText && (
          <button className="btn btn-g sm keep" style={{ width: 230, height: 40, fontSize: 16 }} onClick={onLeave}>
            {leaveText}
          </button>
        )}
      </div>
      <div
        style={{
          position: "absolute",
          left: 350,
          right: 0,
          top: 0,
          display: "flex",
          flexDirection: "column",
          gap: 10,
          alignItems: "flex-end",
        }}
      >
        <div className="pk-rz">
          {(
            raise.presets ?? [
              ["Min", 0],
              ["½ pot", 0],
              ["Pot", 0],
              ["All-in", 0],
            ]
          ).map(([label, value]) => (
            <button
              key={label}
              className="btn btn-g sm"
              style={{ height: 38, padding: "0 14px", fontSize: 16 }}
              disabled={raiseOff}
              onClick={() => raise.set(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="pk-rz">
          <button className="btn btn-p" style={{ width: 140 }} disabled={!myTurn} onClick={onFold}>
            COUCHER
          </button>
          <button className="btn btn-c" style={{ minWidth: 210 }} disabled={!myTurn} onClick={onCall}>
            {callText}
          </button>
          <button
            className="btn btn-g sm"
            style={{ width: 46, padding: 0, height: 56 }}
            disabled={raiseOff}
            onClick={() => raise.step(-bigBlind)}
            aria-label="Moins"
          >
            −
          </button>
          <div className="pk-amt">{fmt(raise.amount)}</div>
          <button
            className="btn btn-g sm"
            style={{ width: 46, padding: 0, height: 56 }}
            disabled={raiseOff}
            onClick={() => raise.step(bigBlind)}
            aria-label="Plus"
          >
            +
          </button>
          <button className="btn btn-y" style={{ minWidth: 200 }} disabled={raiseOff} onClick={onRaise}>
            {raiseText}
          </button>
        </div>
      </div>
    </div>
  );
}
