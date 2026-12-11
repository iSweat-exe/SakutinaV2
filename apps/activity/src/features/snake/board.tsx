import type { SnakeView } from "@sakutina/activity-protocol";
import { CELL, itemClass, slotColor } from "./constants.ts";
import { ItemIcon } from "./icons.tsx";

type Edge = Readonly<{ left: number; top: number; width: number; height: number; d: string }>;

/** Arrows on the four edges: the grid wraps, so leaving one side comes back on the other. */
const EDGES: readonly Edge[] = [
  { left: 482, top: 2, width: 36, height: 16, d: "M4 12 18 4 32 12" },
  { left: 482, top: 532, width: 36, height: 16, d: "M4 4 18 12 32 4" },
  { left: 2, top: 267, width: 16, height: 36, d: "M12 4 4 18 12 32" },
  { left: 982, top: 267, width: 16, height: 36, d: "M4 4 12 18 4 32" },
];

/** The 40 × 22 grid: every cell is a positioned div (`left = x * 25`, `top = y * 25`). */
export function Board({ view }: { view: SnakeView }) {
  const byId = new Map(view.players.map((player) => [player.memberId, player]));

  return (
    <div className="sn-mapf">
      <div className="sn-map">
        {EDGES.map((edge) => (
          <svg
            key={edge.d}
            className="sn-edge"
            style={{ left: edge.left, top: edge.top }}
            width={edge.width}
            height={edge.height}
            viewBox={`0 0 ${edge.width} ${edge.height}`}
          >
            <path d={edge.d} fill="none" stroke="#3fd8ff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ))}
        {view.items.map((item) => (
          <div key={item.id} className={itemClass(item.kind)} style={{ left: item.x * CELL, top: item.y * CELL }}>
            <ItemIcon kind={item.kind} />
          </div>
        ))}
        {view.snakes.map((body) => {
          const player = byId.get(body.memberId);
          const fx = player
            ? `${player.fx.speed > 0 ? " sn-fxs" : ""}${player.fx.slow > 0 ? " sn-fxl" : ""}${player.fx.inv > 0 ? " sn-fxi" : ""}`
            : "";
          const color = slotColor(player?.slot ?? 0);

          return body.cells.map(([x, y], index) => (
            <div
              key={`${body.memberId}-${index}`}
              className={`sn-sg${index === 0 ? ` sn-hd sn-d${body.dir}` : ""}${index % 2 ? " sn-alt" : ""}${fx}`}
              style={{ left: x * CELL, top: y * CELL, background: color }}
            />
          ));
        })}
        {view.pops.map((pop) => (
          <div
            key={pop.id}
            className={`sn-pk sn-${pop.kind} sn-p${["a", "b", "c2", "d"][pop.id % 4]}`}
            style={{ left: pop.x * CELL, top: pop.y * CELL }}
          />
        ))}
      </div>
    </div>
  );
}
