import { DENOMINATIONS } from "@/shared/lib/colors.ts";
import { fmt } from "@/shared/lib/format.ts";
import { outline } from "@/shared/ui/outline.ts";
import { Chip } from "@/shared/ui/chip.tsx";

const rowStyle = { display: "flex", alignItems: "center" } as const;

export function BetControls({
  chipColor,
  canAdd,
  onAdd,
  onClear,
  amount,
  canBet,
  onBet,
}: {
  chipColor: string | undefined;
  canAdd: (value: number) => boolean;
  onAdd: (value: number) => void;
  onClear: () => void;
  amount: number;
  canBet: boolean;
  onBet: () => void;
}) {
  return (
    <div style={{ ...rowStyle, gap: 14 }}>
      {[...DENOMINATIONS].reverse().map(([value, color]) => (
        <button
          key={value}
          className="chipbtn"
          disabled={!canAdd(value)}
          onClick={() => onAdd(value)}
          aria-label={`Ajouter ${value} à la mise`}
        >
          <Chip color={chipColor ?? color} value={value} />
        </button>
      ))}
      <button className="btn btn-g sm" onClick={onClear} aria-label="Effacer la mise">
        Effacer
      </button>
      <button className="btn btn-y lg" disabled={!canBet} onClick={onBet}>
        MISER <span style={{ ...rowStyle, display: "inline-flex", gap: 6 }}>{fmt(amount)}</span>
      </button>
    </div>
  );
}

export function TurnControls({
  canDouble,
  onHit,
  onStand,
  onDouble,
}: {
  canDouble: boolean;
  onHit: () => void;
  onStand: () => void;
  onDouble: () => void;
}) {
  return (
    <div style={{ ...rowStyle, gap: 18 }}>
      <button className="btn btn-c lg" onClick={onHit}>
        TIRER
      </button>
      <button className="btn btn-p lg" onClick={onStand}>
        RESTER
      </button>
      <button className="btn btn-y lg" disabled={!canDouble} onClick={onDouble}>
        DOUBLER ×2
      </button>
    </div>
  );
}

export function BrokeControls({ onBack }: { onBack: () => void }) {
  return (
    <div style={{ ...rowStyle, gap: 16 }}>
      <div className="dsp" style={{ fontSize: 26, ...outline(6) }}>
        Tu n'as plus de jetons
      </div>
      <button className="btn btn-y keep" onClick={onBack}>
        Retour au salon
      </button>
    </div>
  );
}

export function SettledControls({ secondsLeft, onResults }: { secondsLeft: number; onResults: () => void }) {
  return (
    <div style={{ ...rowStyle, gap: 16 }}>
      <button className="btn btn-g sm" onClick={onResults}>
        Classement
      </button>
      <button className="btn btn-y lg" disabled>
        MANCHE SUIVANTE · {secondsLeft} s
      </button>
    </div>
  );
}

export function WaitingLabel({ text }: { text: string }) {
  return (
    <div className="dsp" style={{ ...rowStyle, fontSize: 26, height: 72, gap: 12, ...outline(6) }}>
      {text}{" "}
      <span className="waitdots">
        <i />
        <i />
        <i />
      </span>
    </div>
  );
}
