import { useCallback } from "react";

import type { InventoryItemView } from "@sakutina/activity-protocol";
import { fmt } from "@/shared/lib/format.ts";
import { useAdventure } from "../shared/adventure-context.tsx";
import { formatWait } from "../shared/times.ts";
import { useAction } from "../shared/use-action.ts";
import { useRemote } from "../shared/use-remote.ts";
import { Loaded, ScreenFrame } from "../shared/ui.tsx";

const EFFECT_NAMES: Readonly<Record<string, string>> = {
  boost_work: "Gain du travail",
  boost_daily: "Récompense quotidienne",
  boost_interest: "Intérêts de la banque",
  tax_shield: "Protection contre l'impôt",
};

function Row({ item, resalePercent, onChanged }: { item: InventoryItemView; resalePercent: number; onChanged: () => void }) {
  const { client, notify, refreshOverview } = useAdventure();
  const { busy, run } = useAction();

  async function use() {
    const reply = await run(() => client.call("inventory_use", { itemId: item.id }));

    if (!reply) return;

    notify(reply.data.money > 0 ? `${reply.data.name} utilisé : +${fmt(reply.data.money)}` : `${reply.data.name} utilisé.`);
    refreshOverview();
    onChanged();
  }

  async function sell() {
    const reply = await run(() => client.call("inventory_sell", { itemId: item.id, quantity: 1 }));

    if (!reply) return;

    notify(`${reply.data.name} revendu : +${fmt(reply.data.total)}`);
    onChanged();
  }

  return (
    <li className="av-card av-row-card">
      <div>
        <strong className="dsp">
          {item.icon ? `${item.icon} ` : ""}
          {item.name} <span className="av-hint">×{fmt(item.quantity)}</span>
        </strong>
        <p className="av-hint">{item.description}</p>
      </div>
      <div className="av-row">
        {item.usable && (
          <button className="btn btn-c sm" disabled={busy} onClick={() => void use()}>
            Utiliser
          </button>
        )}
        {item.sellable && (
          <button className="btn btn-g sm" disabled={busy} onClick={() => void sell()} title={`Rend ${resalePercent} % du prix`}>
            Revendre
          </button>
        )}
      </div>
    </li>
  );
}

/** Items bought in the shop. The professions' resources are in the « Métiers » screen. */
export function InventoryScreen() {
  const { client } = useAdventure();
  const remote = useRemote(useCallback(() => client.call("inventory"), [client]));

  return (
    <ScreenFrame title="Inventaire" hint="Tes objets de la boutique. Les récoltes et les prises sont dans Métiers.">
      <Loaded remote={remote}>
        {(inventory) => (
          <>
            {inventory.effects.length > 0 && (
              <>
                <h3 className="dsp av-sub">Effets en cours</h3>
                <ul className="av-list">
                  {inventory.effects.map((effect) => (
                    <li key={`${effect.kind}-${effect.expiresAt}`} className="av-card av-row-card">
                      <strong className="dsp">{EFFECT_NAMES[effect.kind] ?? effect.kind}</strong>
                      <span className="av-hint">
                        ×{effect.percent / 100} pendant encore {formatWait(effect.expiresAt - Date.now())}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <h3 className="dsp av-sub">Objets</h3>
            {inventory.items.length === 0 ? (
              <p className="av-note">Rien dans ton sac : fais un tour à la boutique.</p>
            ) : (
              <ul className="av-list">
                {inventory.items.map((item) => (
                  <Row key={item.id} item={item} resalePercent={inventory.resalePercent} onChanged={remote.reload} />
                ))}
              </ul>
            )}
          </>
        )}
      </Loaded>
    </ScreenFrame>
  );
}
