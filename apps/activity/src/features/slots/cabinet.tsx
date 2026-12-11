import { fmt } from "@/shared/lib/format.ts";
import { Coin } from "@/shared/ui/coin.tsx";
import type { Column, ReelState } from "./reels.ts";
import { Sym } from "./symbols.tsx";

type Props = Readonly<{
  columns: readonly Column[];
  reels: readonly ReelState[];
  winCells: ReadonlySet<number>;
  tease: boolean;
  fast: boolean;
  pot: number;
  bet: number;
  wonShown: number;
  small: Readonly<{ amount: number }> | null;
}>;

/** The machine itself: bulbs, pot, the three reels, the bet and win displays. */
export function Cabinet({ columns, reels, winCells, tease, fast, pot, bet, wonShown, small }: Props) {
  return (
    <div className={`sl-cab${tease ? " tease" : ""}${fast ? " fast" : ""}`}>
      <div className="sl-bulbs">
        {Array.from({ length: 17 }, (_, i) => (
          <i key={i} className={`sl-bulb ${i % 2 ? "a" : "b"}`} />
        ))}
      </div>
      <div className="sl-jp">
        <span className="dsp" style={{ fontSize: 20, color: "#d6c8ff", letterSpacing: ".08em" }}>
          CAGNOTTE
        </span>
        <b className="dsp" style={{ fontSize: 34, color: "#ffcf3f", textShadow: "0 0 12px rgba(255,207,63,.7)" }}>
          {fmt(pot)}
        </b>
        <Coin />
      </div>
      <div className="sl-reelwin">
        {columns.map((column, reel) => {
          const state = reels[reel]!;
          const cells = column.cells.slice();

          if (state !== "spin") {
            cells[3] = column.fin[0];
            cells[4] = column.fin[1];
            cells[5] = column.fin[2];
          }

          return (
            <div key={reel} className="sl-reel">
              <div className={`sl-strip ${state}`}>
                {cells.map((symbol, index) => (
                  <div key={index} className={`sl-ch${state !== "spin" && index === 4 && winCells.has(reel) ? " win" : ""}`}>
                    <Sym id={symbol} size={84} />
                  </div>
                ))}
              </div>
            </div>
          );
        })}
        <div className="sl-sh" />
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 108,
            height: 108,
            border: "4px solid rgba(255,207,63,.55)",
            borderLeft: 0,
            borderRight: 0,
            pointerEvents: "none",
          }}
          aria-hidden="true"
        />
      </div>
      <div style={{ position: "absolute", left: 36, right: 36, top: 452, display: "flex", gap: 24 }}>
        <div className="sl-led">
          <small>MISE</small>
          <b>{fmt(bet)}</b>
        </div>
        <div className="sl-led">
          <small>GAIN</small>
          <b>{fmt(wonShown)}</b>
        </div>
      </div>
      {small && (
        <div className="sl-small" style={{ left: 300 }}>
          +{fmt(small.amount)}
        </div>
      )}
    </div>
  );
}
