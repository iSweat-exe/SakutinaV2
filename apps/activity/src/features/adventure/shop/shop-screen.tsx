import { useCallback, useState } from "react";

import type { ShopItemView } from "@sakutina/activity-protocol";
import { useAdventure } from "../shared/adventure-context.tsx";
import { useAction } from "../shared/use-action.ts";
import { useRemote } from "../shared/use-remote.ts";
import { Cost, Loaded, QuantityPicker, ScreenFrame } from "../shared/ui.tsx";

/** Only objects and consumables pile up; a role or a boost is bought one at a time. */
const stackable = (item: ShopItemView): boolean => item.kind === "object" || item.kind === "consumable";

function ShopCard({ item, onBought }: { item: ShopItemView; onBought: () => void }) {
  const { client, notify } = useAdventure();
  const { busy, run } = useAction();
  const [quantity, setQuantity] = useState(1);
  const soldOut = item.stock !== null && item.stock <= 0;

  async function buy() {
    const reply = await run(() => client.call("shop_buy", { itemId: item.id, quantity }));

    if (!reply) return;

    notify(reply.data.replayed ? "Déjà acheté." : `${reply.data.name} ×${reply.data.quantity} acheté.`);
    onBought();
  }

  return (
    <li className="av-card av-item">
      <div className="av-row">
        <strong className="dsp">
          {item.icon ? `${item.icon} ` : ""}
          {item.name}
        </strong>
        {item.category && <span className="av-hint">{item.category}</span>}
      </div>
      <p className="av-hint av-item-text">{item.description}</p>
      <p className="av-hint">
        {item.stock !== null ? `Stock : ${item.stock}` : "Stock illimité"}
        {item.maxPerMember !== null ? ` · ${item.maxPerMember} max par membre` : ""}
      </p>
      <div className="av-row">
        <Cost amount={item.price * quantity} />
        {stackable(item) && <QuantityPicker value={quantity} options={[1, 5, 10]} onChange={setQuantity} />}
      </div>
      <button className="btn btn-y sm" disabled={busy || soldOut} onClick={() => void buy()}>
        {soldOut ? "Épuisé" : "Acheter"}
      </button>
    </li>
  );
}

export function ShopScreen() {
  const { client } = useAdventure();
  const remote = useRemote(useCallback(() => client.call("shop"), [client]));

  return (
    <ScreenFrame title="Boutique" hint="Les articles de ton serveur : l'argent dépensé retourne à la réserve.">
      <Loaded remote={remote}>
        {(shop) =>
          !shop.open ? (
            <p className="av-note">La boutique est fermée sur ce serveur.</p>
          ) : shop.items.length === 0 ? (
            <p className="av-note">Rien n'est en vente pour l'instant.</p>
          ) : (
            <ul className="av-grid2 av-plain">
              {shop.items.map((item) => (
                <ShopCard key={item.id} item={item} onBought={remote.reload} />
              ))}
            </ul>
          )
        }
      </Loaded>
    </ScreenFrame>
  );
}
