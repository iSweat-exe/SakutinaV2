import { useMemo } from "react";

import type { RouletteView } from "@sakutina/activity-protocol";
import { colorOf, tierColor } from "@/shared/lib/colors.ts";
import { Chip } from "@/shared/ui/chip.tsx";
import { CELLS } from "./layout.ts";
import { wins } from "./rules.ts";

type BoardProps = Readonly<{
  slip: Readonly<Record<string, number>>;
  result: number | null;
  slips: RouletteView["slips"];
  you: string;
  onPlace: (key: string) => void;
}>;

/** The betting layout. Coloured dots show where the other players have committed chips. */
export function BettingBoard({ slip, result, slips, you, onPlace }: BoardProps) {
  const dots = useMemo(() => {
    const byCell: Record<string, string[]> = {};

    for (const entry of slips) {
      if (entry.memberId !== you) (byCell[entry.key] ??= []).push(colorOf(entry.memberId));
    }

    return byCell;
  }, [slips, you]);

  return (
    <div className="felt2">
      <div className="bgrid">
        {CELLS.map((cell) => {
          const amount = slip[cell.key] ?? 0;
          const winning = result !== null && wins(cell.key, result);

          return (
            <button
              key={cell.key}
              className={`cell ${cell.kind}${winning ? " win" : ""}`}
              style={{ gridColumn: cell.col, gridRow: cell.row }}
              onClick={() => onPlace(cell.key)}
              aria-label={`Miser sur ${cell.name}`}
            >
              <span>{cell.label}</span>
              {amount > 0 && <Chip className="mc" color={tierColor(amount)} value={amount} />}
              <span className="dots">
                {(dots[cell.key] ?? []).map((color, index) => (
                  <i key={index} style={{ background: color }} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
