import { useCallback, useState } from "react";

import type { StockView } from "@sakutina/activity-protocol";
import { fmt } from "@/shared/lib/format.ts";
import { useAdventure } from "../shared/adventure-context.tsx";
import { useAction } from "../shared/use-action.ts";
import { useRemote } from "../shared/use-remote.ts";
import { Cost, Loaded, QuantityPicker, ScreenFrame } from "../shared/ui.tsx";

/** A price in cents of a coin, shown with its decimals. */
const price = (cents: number): string => (cents / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Change({ percent }: { percent: number | null }) {
  if (percent === null) return <span className="av-hint">Variation inconnue</span>;

  const up = percent >= 0;

  return (
    <span className={up ? "av-up" : "av-down"}>
      {up ? "+" : "−"}
      {Math.abs(percent).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} % sur 24 h
    </span>
  );
}

function StockCard({ stock, onTraded }: { stock: StockView; onTraded: () => void }) {
  const { client, notify } = useAdventure();
  const { busy, run } = useAction();
  const [count, setCount] = useState(1);

  async function trade(side: "buy" | "sell") {
    const reply = await run(() => client.call("market_trade", { asset: stock.asset, side, count }));

    if (!reply) return;

    notify(
      reply.data.replayed
        ? "Ordre déjà passé."
        : `${side === "buy" ? "Acheté" : "Vendu"} : ${fmt(reply.data.shares)} action(s) pour ${fmt(reply.data.value)} (frais ${fmt(reply.data.fee)}).`,
    );
    onTraded();
  }

  return (
    <article className="av-card">
      <h3 className="dsp">{stock.name}</h3>
      <p className="av-big">{stock.priceCents > 0 ? price(stock.priceCents) : "—"}</p>
      <Change percent={stock.changePercent} />
      <p className="av-hint">
        Tu en détiens {fmt(stock.held)}
        {stock.maxHeld !== null ? ` sur ${fmt(stock.maxHeld)} permises` : ""} · valeur <Cost amount={stock.holdingValue} />
      </p>
      <p className="av-hint">Frais de {stock.feePercent} % sur chaque ordre. Le serveur est la contrepartie.</p>
      {!stock.tradable && <p className="av-bad">Cours indisponible : aucun échange pour l'instant.</p>}
      <div className="av-row">
        <QuantityPicker value={count} options={[1, 5, 10]} onChange={setCount} />
        <button className="btn btn-y sm" disabled={busy || !stock.tradable} onClick={() => void trade("buy")}>
          Acheter
        </button>
        <button className="btn btn-g sm" disabled={busy || !stock.tradable || stock.held < count} onClick={() => void trade("sell")}>
          Vendre
        </button>
      </div>
    </article>
  );
}

export function MarketScreen() {
  const { client, refreshOverview } = useAdventure();
  const remote = useRemote(useCallback(() => client.call("market"), [client]));
  const reload = () => {
    remote.reload();
    refreshOverview();
  };

  return (
    <ScreenFrame title="Bourse" hint="L'action du Casino suit la caisse du casino ; l'action Nasdaq suit le vrai cours.">
      <Loaded remote={remote}>
        {(market) => (
          <div className="av-grid2">
            {market.stocks.map((stock) => (
              <StockCard key={stock.asset} stock={stock} onTraded={reload} />
            ))}
          </div>
        )}
      </Loaded>
    </ScreenFrame>
  );
}
