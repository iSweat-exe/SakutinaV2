import type { SnakePlayer, SnakeView } from "@sakutina/activity-protocol";
import { fmt } from "@/shared/lib/format.ts";
import { BackButton } from "@/shared/ui/back-button.tsx";
import { Coin } from "@/shared/ui/coin.tsx";
import { WalletPill } from "@/shared/ui/wallet-pill.tsx";
import { ITEM_NAMES, itemClass } from "./constants.ts";
import { ItemIcon } from "./icons.tsx";

const TIMED = ["speed", "slow", "inv"] as const;

/** Bottom bar: the bonus held, the effects running on you, the pot, your wallet. */
export function InventoryBar({ view, me, onBack }: { view: SnakeView; me: SnakePlayer | null; onBack: () => void }) {
  return (
    <div
      style={{
        position: "absolute",
        left: 14,
        right: 14,
        top: 662,
        height: 52,
        display: "flex",
        alignItems: "center",
        gap: 18,
        zIndex: 10,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <div className="sn-slot">
          {me?.held && (
            <div className={itemClass(me.held)}>
              <ItemIcon kind={me.held} />
            </div>
          )}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
          <div className="dsp" style={{ fontSize: 18 }}>
            {me?.held ? ITEM_NAMES[me.held] : "Inventaire vide"}
          </div>
          <div className="sn-fr">
            <span className="sn-key">ESPACE</span> pour l'utiliser
          </div>
        </div>
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flex: 1, minWidth: 0 }}>
        {me &&
          TIMED.filter((kind) => me.fx[kind] > 0).map((kind) => (
            <div key={kind} style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <div className={itemClass(kind)} style={{ position: "static", animation: "none", width: 26, height: 26 }}>
                <ItemIcon kind={kind} />
              </div>
              <b className="dsp" style={{ fontSize: 18 }}>
                {Math.ceil(me.fx[kind] / 1000)}s
              </b>
            </div>
          ))}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span className="dsp" style={{ fontSize: 18, color: "var(--muted)" }}>
          Cagnotte
        </span>
        <Coin />
        <b className="dsp" style={{ fontSize: 26, color: "var(--y)" }}>
          {fmt(view.pot)}
        </b>
      </div>
      <WalletPill value={view.balance ?? 0} />
      <BackButton onClick={onBack} />
    </div>
  );
}
