import type { SnakeView } from "@sakutina/activity-protocol";
import { LEGEND, itemClass, slotColor } from "./constants.ts";
import { ItemIcon } from "./icons.tsx";

const panel = {
  position: "absolute",
  top: 98,
  height: 550,
  padding: "12px 10px",
  display: "flex",
  flexDirection: "column",
  gap: 8,
} as const;

/** Who eliminated whom, most recent first. */
export function FeedPanel({ view }: { view: SnakeView }) {
  const byId = new Map(view.players.map((player) => [player.memberId, player]));

  return (
    <div className="panel" style={{ ...panel, left: 10, width: 118, overflow: "hidden" }}>
      <div className="dsp" style={{ fontSize: 18 }}>
        Fil du jeu
      </div>
      {view.feed.map((entry) => {
        const victim = byId.get(entry.victim);
        const killer = entry.killer ? byId.get(entry.killer) : undefined;
        const victimColor = victim ? slotColor(victim.slot) : "#fff";

        return (
          <div key={entry.id} className="sn-fr">
            {entry.how === "hit" && killer ? (
              <>
                <b style={{ color: slotColor(killer.slot) }}>{killer.name}</b> a éliminé{" "}
                <b style={{ color: victimColor }}>{victim?.name}</b>
              </>
            ) : (
              <>
                <b style={{ color: victimColor }}>{victim?.name}</b> {entry.how === "head" ? "tête contre tête" : "se mord la queue"}
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function LegendPanel() {
  return (
    <div className="panel" style={{ ...panel, left: 1152, width: 120, gap: 9 }}>
      <div className="dsp" style={{ fontSize: 18 }}>
        Objets
      </div>
      {LEGEND.map((entry) => (
        <div key={entry.kind} style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ position: "relative", width: 28, height: 28, flex: "none" }}>
            <div className={itemClass(entry.kind)} style={{ left: 1, top: 1, animation: "none" }}>
              <ItemIcon kind={entry.kind} />
            </div>
          </div>
          <div className="sn-fr" style={{ lineHeight: 1.15, color: "#fff" }}>
            {entry.title}
            <br />
            <span style={{ color: "var(--muted)" }}>{entry.sub}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
