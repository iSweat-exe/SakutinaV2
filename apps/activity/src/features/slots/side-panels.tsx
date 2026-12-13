import type { SlotSymbol, SlotsView } from "@sakutina/activity-protocol";
import { PlayerName } from "@/shared/ui/dev-name.tsx";
import { fmt } from "@/shared/lib/format.ts";
import { PlayerAvatar } from "@/shared/ui/avatar.tsx";
import { PAY_ORDER, describe } from "./reels.ts";
import { Sym } from "./symbols.tsx";

const panelStyle = { position: "absolute", top: 84, height: 516, padding: "18px 14px", display: "flex", flexDirection: "column" } as const;

/** Wins of the room, shown once their reels have stopped. `fresh` replays the entry animation when a new win lands. */
export function FeedPanel({ feed, fresh }: { feed: SlotsView["feed"]; fresh: number }) {
  return (
    <div className="panel" style={{ ...panelStyle, left: 24, width: 290, gap: 10 }}>
      <div className="dsp" style={{ fontSize: 24, padding: "0 6px" }}>
        Gains du salon
      </div>
      {feed.length === 0 && (
        <div style={{ fontSize: 14, color: "var(--muted)", padding: "0 6px" }}>Les gains de la table apparaissent ici.</div>
      )}
      {feed.map((entry, index) => (
        <div key={entry.id} className={`sl-feed${index === 0 ? ` sl-fr${fresh % 2}` : ""}`}>
          <PlayerAvatar id={entry.memberId} name={entry.name} size={40} font={18} />
          <div style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: 1 }}>
            <b
              className="dsp"
              style={{ fontSize: 18, lineHeight: 1.1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
            >
              <PlayerName id={entry.memberId} name={entry.name} />
            </b>
            <span style={{ fontSize: 13, color: "var(--muted)" }}>{describe(entry.reels, entry.jackpot)}</span>
          </div>
          <b className="dsp" style={{ fontSize: 22, color: "var(--y)" }}>
            +{fmt(entry.payout + entry.jackpot)}
          </b>
        </div>
      ))}
    </div>
  );
}

type PayRow = Readonly<{ symbol: SlotSymbol; rule: string; multiplier: string }>;

const payRows = (pays: SlotsView["pays"]): PayRow[] => [
  ...PAY_ORDER.map((symbol) => ({ symbol, rule: "3 alignés", multiplier: `×${pays.triple[symbol]}` })),
  { symbol: "cherry", rule: "2 cerises", multiplier: `×${fmt(pays.twoCherries)}` },
];

export function PayTable({ pays }: { pays: SlotsView["pays"] }) {
  return (
    <div className="panel" style={{ ...panelStyle, left: 1008, width: 248, gap: 8 }}>
      <div className="dsp" style={{ fontSize: 24, padding: "0 6px" }}>
        Tableau des gains
      </div>
      {payRows(pays).map((row, index) => (
        <div key={index} className="sl-prow">
          <div className="sl-mini">
            <Sym id={row.symbol} size={42} />
          </div>
          <span style={{ fontSize: 14, color: "var(--muted)", flex: 1 }}>{row.rule}</span>
          <b className="dsp" style={{ fontSize: 24, color: "var(--y)" }}>
            {row.multiplier}
          </b>
        </div>
      ))}
      <div style={{ marginTop: "auto", fontSize: 13, color: "var(--muted)", padding: "0 6px", lineHeight: 1.35 }}>
        Une seule ligne paie : celle du milieu. Trois 7 remportent aussi la cagnotte. Mêmes règles et mêmes probabilités que /casino slots.
      </div>
    </div>
  );
}
