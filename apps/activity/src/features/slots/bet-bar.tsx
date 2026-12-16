import { fmt } from "@/shared/lib/format.ts";

type Props = Readonly<{
  bet: number;
  /** The reels are turning: the bet cannot change, and a click on the main button stops them. */
  locked: boolean;
  /** The pull was sent and the server has not answered yet. */
  waiting: boolean;
  spinning: boolean;
  poor: boolean;
  turbo: boolean;
  onStep: (direction: number) => void;
  onMax: () => void;
  onSpin: () => void;
  onTurbo: () => void;
}>;

export function BetBar({ bet, locked, waiting, spinning, poor, turbo, onStep, onMax, onSpin, onTurbo }: Props) {
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: 624,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 16,
        zIndex: 30,
      }}
    >
      <button className="btn btn-g sl-stepb" onClick={() => onStep(-1)} disabled={locked} aria-label="Diminuer la mise">
        −
      </button>
      <div className="pill" style={{ height: 56, minWidth: 140, justifyContent: "center", padding: "0 18px" }}>
        <span className="tag">Mise</span>
        <span className="dsp" style={{ fontSize: 28, color: "var(--y)" }}>
          {fmt(bet)}
        </span>
      </div>
      <button className="btn btn-g sl-stepb" onClick={() => onStep(1)} disabled={locked} aria-label="Augmenter la mise">
        +
      </button>
      <button className="btn btn-g" onClick={onMax} disabled={locked}>
        MAX
      </button>
      <button className="btn btn-y lg" style={{ minWidth: 250 }} onClick={onSpin} disabled={waiting || (poor && !spinning)}>
        {spinning ? "STOP" : poor ? "PLUS DE JETONS" : "TOURNER"}
      </button>
      <button className={`btn ${turbo ? "btn-y" : "btn-g"}`} onClick={onTurbo} aria-pressed={turbo} aria-label="Mode turbo">
        TURBO
      </button>
    </div>
  );
}

export function Lever({ pulls, onPull, disabled }: { pulls: number; onPull: () => void; disabled: boolean }) {
  return (
    <button className={`sl-lever sl-lp${pulls === 0 ? "x" : pulls % 2}`} onClick={onPull} disabled={disabled} aria-label="Tirer le levier">
      <div className="sl-lvslot" />
      <div className="sl-lvstick" />
      <div className="sl-lvball" />
    </button>
  );
}
