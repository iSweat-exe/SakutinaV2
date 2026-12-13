import type { SnakePlayer, SnakeView } from "@sakutina/activity-protocol";
import { PlayerName } from "@/shared/ui/dev-name.tsx";
import { clock } from "@/shared/lib/format.ts";
import { outline } from "@/shared/ui/outline.ts";
import { PlayerAvatar } from "@/shared/ui/avatar.tsx";
import { slotColor } from "./constants.ts";

/** Round wins as three pips; the same on the player cards and the final table. */
export function Pips({ wins }: { wins: number }) {
  return (
    <div className="sn-pips">
      {[0, 1, 2].map((k) => (
        <i key={k} className={`sn-pip${k < wins ? " sn-on" : ""}`} />
      ))}
    </div>
  );
}

const EFFECTS = [
  ["speed", "#ffcf3f"],
  ["slow", "#8b4dff"],
  ["inv", "#ff4f8b"],
] as const;

function PlayerCard({ player, you, dead, avatar }: { player: SnakePlayer; you: boolean; dead: boolean; avatar: number }) {
  return (
    <div className={`sn-hcard${you ? " sn-me" : ""}${dead ? " sn-dead" : ""}`} style={{ borderColor: slotColor(player.slot) }}>
      <PlayerAvatar id={player.memberId} name={player.name} size={avatar} font={18} style={{ background: slotColor(player.slot) }} />
      <div style={{ display: "flex", flexDirection: "column", gap: 5, minWidth: 0, flex: 1 }}>
        <div className="sn-nm">
          <PlayerName id={player.memberId} name={player.name} />
          {you ? " (toi)" : ""}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Pips wins={player.wins} />
          <span className="dsp" style={{ fontSize: 15, color: "var(--muted)" }}>
            ✕ {player.kills}
          </span>
        </div>
        <div style={{ display: "flex", gap: 4, height: 11 }}>
          {EFFECTS.map(([kind, color]) => player.fx[kind] > 0 && <i key={kind} className="sn-fxd" style={{ background: color }} />)}
        </div>
      </div>
    </div>
  );
}

/** Round counter, clock, and one card per player. */
export function PlayerBar({ view, playing }: { view: SnakeView; playing: boolean }) {
  const avatar = view.players.length > 4 ? 34 : 44;

  return (
    <div style={{ position: "absolute", left: 14, top: 8, right: 14, height: 80, display: "flex", gap: 8, zIndex: 10 }}>
      <div className="sn-rblock">
        <div className="dsp" style={{ fontSize: 18, letterSpacing: ".06em", ...outline(5) }}>
          MANCHE {Math.min(view.round, view.rounds)}/{view.rounds}
        </div>
        <div className="dsp" style={{ fontSize: 30, color: "var(--y)", ...outline(7) }}>
          {clock(view.timeLeftMs)}
        </div>
      </div>
      {view.players.map((player) => (
        <PlayerCard
          key={player.memberId}
          player={player}
          you={player.memberId === view.you}
          avatar={avatar}
          dead={playing && (!player.alive || player.left) && view.phase !== "count"}
        />
      ))}
    </div>
  );
}
