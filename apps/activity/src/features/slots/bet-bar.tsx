import { fmt } from "@/shared/lib/format.ts";

type Props = Readonly<{
  bet: number;
  busy: boolean;
  spinning: boolean;
  poor: boolean;
  onStep: (direction: number) => void;
  onMax: () => void;
  onSpin: () => void;
}>;

export function BetBar({ bet, busy, spinning, poor, onStep, onMax, onSpin }: Props) {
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
      <button className="btn btn-g sl-stepb" onClick={() => onStep(-1)} disabled={busy} aria-label="Diminuer la mise">
        −
      </button>
      <div className="pill" style={{ height: 56, minWidth: 140, justifyContent: "center", padding: "0 18px" }}>
        <span className="tag">Mise</span>
        <span className="dsp" style={{ fontSize: 28, color: "var(--y)" }}>
          {fmt(bet)}
        </span>
      </div>
      <button className="btn btn-g sl-stepb" onClick={() => onStep(1)} disabled={busy} aria-label="Augmenter la mise">
        +
      </button>
      <button className="btn btn-g" onClick={onMax} disabled={busy}>
        MAX
      </button>
      <button className="btn btn-y lg" style={{ minWidth: 250 }} onClick={onSpin} disabled={busy || poor}>
        {spinning ? "ÇA TOURNE…" : poor ? "PLUS DE JETONS" : "TOURNER"}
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
