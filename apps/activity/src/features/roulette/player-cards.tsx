import type { RoulettePlayer } from "@sakutina/activity-protocol";
import { PlayerName } from "@/shared/ui/dev-name.tsx";
import { fmt, signed } from "@/shared/lib/format.ts";
import { PlayerAvatar } from "@/shared/ui/avatar.tsx";
import { keyName } from "./layout.ts";

type Props = Readonly<{
  players: readonly RoulettePlayer[];
  you: string;
  spectator: boolean;
  round: number;
  landed: boolean;
  /** Your own slip, read from the screen (it may not be committed yet). */
  slip: Readonly<Record<string, number>>;
  slipTotal: number;
  committed: boolean;
}>;

function subtitle(player: RoulettePlayer, mine: boolean, slip: Props["slip"], slipTotal: number): string {
  const cells = mine ? Object.keys(slip).length : player.cells;

  if (mine) return cells ? `${fmt(slipTotal)} sur ${cells} case${cells > 1 ? "s" : ""}` : "Pas encore misé";

  const first = player.firstKey;

  return player.ready && first ? `${keyName(first)}${cells > 1 ? ` + ${cells - 1}` : ""} · ${fmt(player.total)}` : "Réfléchit…";
}

/** Up to four players, you first; each shows what they staked once ready. */
export function PlayerCards({ players, you, spectator, round, landed, slip, slipTotal, committed }: Props) {
  const ordered = [...players.filter((player) => player.memberId === you), ...players.filter((player) => player.memberId !== you)].slice(
    0,
    4,
  );

  return (
    <div
      style={{ position: "absolute", left: 479, top: 558, width: 752, display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px 16px" }}
    >
      {ordered.map((player) => {
        const mine = !spectator && player.memberId === you;

        return (
          <div key={player.memberId} className={`pc2${mine ? " me" : ""}`}>
            <PlayerAvatar id={player.memberId} name={player.name} size={46} font={22} />
            <div style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: 1 }}>
              <b className="dsp" style={{ fontSize: 20, lineHeight: 1.1 }}>
                <PlayerName id={player.memberId} name={player.name} />
                {mine ? " (toi)" : ""}
              </b>
              <span
                style={{
                  fontSize: 14,
                  color: mine ? "#fff" : "#d6c8ff",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {subtitle(player, mine, slip, slipTotal)}
              </span>
            </div>
            {(mine ? committed : player.ready) && (
              <div className="okc">
                <svg width="14" height="14" viewBox="0 0 22 22" aria-label="Prêt">
                  <path
                    d="M4 11.500l5 5L18 6"
                    fill="none"
                    stroke="#170b38"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            )}
            {landed && player.net !== null && (
              <div key={round} className={`dlt2 ${player.net > 0 ? "pos" : "neg"}`}>
                {signed(player.net)}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
