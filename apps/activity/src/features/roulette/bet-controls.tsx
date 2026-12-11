import { tierColor } from "@/shared/lib/colors.ts";
import { Chip } from "@/shared/ui/chip.tsx";

export const CHIP_VALUES = [5, 10, 25, 100] as const;

type Props = Readonly<{
  chip: number;
  onChip: (value: number) => void;
  canUndo: boolean;
  canClear: boolean;
  canRebet: boolean;
  onUndo: () => void;
  onClear: () => void;
  onRebet: () => void;
  committed: boolean;
  canReady: boolean;
  readyText: string;
  onReady: () => void;
}>;

export function BetControls({
  chip,
  onChip,
  canUndo,
  canClear,
  canRebet,
  onUndo,
  onClear,
  onRebet,
  committed,
  canReady,
  readyText,
  onReady,
}: Props) {
  return (
    <div style={{ position: "absolute", left: 479, top: 454, width: 752, height: 92, display: "flex", alignItems: "center", gap: 22 }}>
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        {CHIP_VALUES.map((value) => (
          <button
            key={value}
            className={`chipbtn${chip === value ? " sel" : ""}`}
            onClick={() => onChip(value)}
            aria-label={`Jeton de ${value}`}
          >
            <Chip color={tierColor(value)} value={value} />
          </button>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, width: 236 }}>
        <button className="btn btn-g sm" style={{ padding: 0 }} onClick={onUndo} disabled={!canUndo}>
          Annuler
        </button>
        <button className="btn btn-g sm" style={{ padding: 0 }} onClick={onClear} disabled={!canClear}>
          Effacer
        </button>
        <button className="btn btn-g sm" style={{ padding: 0, gridColumn: "1 / span 2" }} onClick={onRebet} disabled={!canRebet}>
          Mêmes mises
        </button>
      </div>
      <button
        className={`btn ${committed ? "btn-c" : "btn-y"} lg`}
        style={{ flex: 1, padding: "0 12px", fontSize: 22 }}
        disabled={!canReady}
        onClick={onReady}
      >
        {readyText}
      </button>
    </div>
  );
}
