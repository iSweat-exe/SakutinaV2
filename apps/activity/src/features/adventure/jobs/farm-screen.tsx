import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { CropView, FarmView, PlotView } from "@sakutina/activity-protocol";
import { useTick } from "@/shared/hooks/use-tick.ts";
import { fmt } from "@/shared/lib/format.ts";
import { useAdventure } from "../shared/adventure-context.tsx";
import { formatGrowth, formatWait } from "../shared/times.ts";
import { useAction } from "../shared/use-action.ts";
import { useRemote } from "../shared/use-remote.ts";
import { Cost, Loaded, QuantityPicker, RarityTag, ScreenFrame } from "../shared/ui.tsx";

const PLOT_LABELS: Readonly<Record<PlotView["state"], string>> = {
  empty: "Libre",
  growing: "Pousse",
  ready: "Prêt !",
  withered: "Fané",
};

function Plot({ plot, left }: { plot: PlotView; left: number | null }) {
  return (
    <li className={`av-plot ${plot.state}`}>
      <span className="av-plot-n">Parcelle {plot.slot + 1}</span>
      <strong className="dsp">{plot.cropName ?? "—"}</strong>
      <span className="av-hint">
        {PLOT_LABELS[plot.state]}
        {plot.state === "growing" && left !== null ? ` · ${formatWait(left)}` : ""}
        {plot.state === "ready" && left !== null ? ` · fane dans ${formatWait(left)}` : ""}
      </span>
    </li>
  );
}

function CropRow({
  crop,
  level,
  free,
  busy,
  onBuy,
  onPlant,
}: {
  crop: CropView;
  level: number;
  free: number;
  busy: boolean;
  onBuy: (crop: CropView, quantity: number) => void;
  onPlant: (crop: CropView) => void;
}) {
  const [quantity, setQuantity] = useState(5);
  const locked = level < crop.minLevel;

  return (
    <li className={`av-card av-row-card${locked ? " locked" : ""}`}>
      <div>
        <strong className="dsp">{crop.name}</strong> <RarityTag rarity={crop.rarity} label={crop.rarityName} />
        <p className="av-hint">
          {formatGrowth(crop.growMs)} · environ {crop.yield} par parcelle · se vend <Cost amount={crop.sellPrice} /> l&apos;unité
        </p>
        <p className="av-hint">
          Graine <Cost amount={crop.seedPrice} /> · en stock : {fmt(crop.seeds)}
          {locked ? ` · niveau ${crop.minLevel} requis` : ""}
        </p>
      </div>
      <div className="av-row">
        <QuantityPicker value={quantity} options={[1, 5, 10]} onChange={setQuantity} />
        <button className="btn btn-g sm" disabled={busy || locked} onClick={() => onBuy(crop, quantity)}>
          Acheter
        </button>
        <button className="btn btn-y sm" disabled={busy || locked || crop.seeds === 0 || free === 0} onClick={() => onPlant(crop)}>
          Planter
        </button>
      </div>
    </li>
  );
}

/** The farm: buy seeds, plant them on the free plots, wait, harvest. The sale is in « Ressources » (shared by every profession). */
export function FarmScreen({ onBack }: { onBack: () => void }) {
  const { client, notify, refreshOverview } = useAdventure();
  const { busy, run } = useAction();
  const remote = useRemote(useCallback(() => client.call("job_view", { professionId: "farming" }), [client]));
  const view: FarmView | null = remote.data?.professionId === "farming" ? remote.data : null;
  const receivedAt = useMemo(() => Date.now(), [view]);
  const reloaded = useRef<FarmView | null>(null);

  useTick(1_000, view !== null);

  // A plot that finishes growing is read again from the server: it decides when it is ready, not this clock.
  useEffect(() => {
    if (!view || reloaded.current === view) return;

    const next = Math.min(...view.plots.filter((plot) => plot.state === "growing").map((plot) => plot.remainingMs ?? Infinity));

    if (!Number.isFinite(next)) return;

    const timer = setTimeout(() => {
      reloaded.current = view;
      remote.reload();
    }, next + 400);

    return () => clearTimeout(timer);
  }, [view, remote]);

  const left = (plot: PlotView): number | null =>
    plot.remainingMs === null ? null : Math.max(plot.remainingMs - (Date.now() - receivedAt), 0);
  const harvestable = view?.plots.some((plot) => plot.state === "ready" || plot.state === "withered") ?? false;

  async function harvest() {
    const reply = await run(() => client.call("job_move", { action: { professionId: "farming", move: "harvest" } }));

    if (!reply) return;

    const { result, view: next } = reply.data;

    if (result.professionId === "farming" && result.move === "harvest") {
      const gathered = result.gathered.map((entry) => `${entry.quantity} × ${entry.name}`).join(", ");

      notify(
        [
          gathered ? `Récolté : ${gathered}` : "",
          result.withered > 0 ? `${result.withered} parcelle(s) fanée(s)` : "",
          result.levelUp ? `Niveau ${result.levelUp} !` : "",
        ]
          .filter(Boolean)
          .join(" · "),
      );
    }

    remote.set(next);
    refreshOverview();
  }

  async function plant(crop: CropView) {
    const reply = await run(() => client.call("job_move", { action: { professionId: "farming", move: "plant", cropId: crop.id } }));

    if (!reply) return;

    if (reply.data.result.professionId === "farming" && reply.data.result.move === "plant") {
      notify(
        `${reply.data.result.planted} × ${reply.data.result.cropName} planté(s) : prêt dans ${formatWait(reply.data.result.remainingMs)}.`,
      );
    }

    remote.set(reply.data.view);
  }

  async function buy(crop: CropView, quantity: number) {
    const reply = await run(() => client.call("job_buy", { itemId: crop.seedId, quantity }));

    if (!reply) return;

    notify(`${crop.seedName} ×${reply.data.quantity} acheté.`);
    remote.reload();
  }

  return (
    <ScreenFrame
      title="Ferme"
      hint="Achète des graines, plante sur tes parcelles libres, attends que ça pousse, récolte puis vends."
      actions={
        <button className="btn btn-g sm" onClick={onBack}>
          Métiers
        </button>
      }
    >
      <Loaded remote={remote}>
        {() =>
          view && (
            <>
              <p className="av-hint">Niveau {view.level} · plus tu montes, plus tu as de parcelles et de cultures.</p>
              <ul className="av-plots av-plain">
                {view.plots.map((plot) => (
                  <Plot key={plot.slot} plot={plot} left={left(plot)} />
                ))}
              </ul>
              <div className="av-row av-sub-row">
                <h3 className="dsp av-sub">Cultures</h3>
                <button className="btn btn-c sm" disabled={busy || !harvestable} onClick={() => void harvest()}>
                  Récolter
                </button>
              </div>
              <ul className="av-list">
                {view.crops.map((crop) => (
                  <CropRow
                    key={crop.id}
                    crop={crop}
                    level={view.level}
                    free={view.plots.filter((plot) => plot.state === "empty").length}
                    busy={busy}
                    onBuy={(entry, quantity) => void buy(entry, quantity)}
                    onPlant={(entry) => void plant(entry)}
                  />
                ))}
              </ul>
            </>
          )
        }
      </Loaded>
    </ScreenFrame>
  );
}
