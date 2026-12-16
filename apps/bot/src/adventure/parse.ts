import type { AdventureAction, JobAction, StockAsset } from "@sakutina/activity-protocol";

/** Largest quantity any single action may ask for; the services enforce their own, smaller, limits. */
const MAX_QUANTITY = 1_000;
const REQUEST_ID = /^[A-Za-z0-9_-]{8,64}$/;
const IDENTIFIER = /^[A-Za-z0-9_.:-]{1,80}$/;

type Fields = Readonly<Record<string, unknown>>;

const identifier = (value: unknown): string | null => (typeof value === "string" && IDENTIFIER.test(value) ? value : null);
const requestId = (fields: Fields): string | null =>
  typeof fields.requestId === "string" && REQUEST_ID.test(fields.requestId) ? fields.requestId : null;
const quantity = (value: unknown): number | null =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 1 && value <= MAX_QUANTITY ? value : null;

function parseJobAction(value: unknown): JobAction | null {
  if (typeof value !== "object" || value === null) return null;

  const fields = value as Fields;

  if (fields.professionId === "farming") {
    if (fields.move === "harvest") return { professionId: "farming", move: "harvest" };

    const cropId = identifier(fields.cropId);

    return fields.move === "plant" && cropId ? { professionId: "farming", move: "plant", cropId } : null;
  }

  if (fields.professionId === "fishing") {
    return fields.move === "cast" || fields.move === "reel" ? { professionId: "fishing", move: fields.move } : null;
  }

  return null;
}

/**
 * Turns an untrusted request body into an action, or `null`. Nothing here decides who the player is or in which server:
 * both come from the session token. Unknown fields are ignored, never forwarded.
 */
export function parseAdventureAction(raw: unknown): AdventureAction | null {
  if (typeof raw !== "object" || raw === null) return null;

  const fields = raw as Fields;

  switch (fields.type) {
    case "overview":
    case "quests":
    case "shop":
    case "inventory":
    case "market":
    case "jobs":
      return { type: fields.type };
    case "daily":
    case "work":
    case "job_sell_all": {
      const id = requestId(fields);

      return id ? { type: fields.type, requestId: id } : null;
    }
    case "shop_buy":
    case "job_buy": {
      const id = requestId(fields);
      const item = identifier(fields.itemId);
      const count = quantity(fields.quantity);

      return id && item && count ? { type: fields.type, requestId: id, itemId: item, quantity: count } : null;
    }
    case "inventory_use": {
      const id = requestId(fields);
      const item = identifier(fields.itemId);

      return id && item ? { type: "inventory_use", requestId: id, itemId: item } : null;
    }
    case "inventory_sell": {
      const id = requestId(fields);
      const item = identifier(fields.itemId);
      const count = quantity(fields.quantity);

      return id && item && count ? { type: "inventory_sell", requestId: id, itemId: item, quantity: count } : null;
    }
    case "market_trade": {
      const id = requestId(fields);
      const count = quantity(fields.count);
      const asset: StockAsset | null = fields.asset === "casino" || fields.asset === "nasdaq" ? fields.asset : null;
      const side = fields.side === "buy" || fields.side === "sell" ? fields.side : null;

      return id && count && asset && side ? { type: "market_trade", requestId: id, asset, side, count } : null;
    }
    case "job_unlock": {
      const id = requestId(fields);
      const profession = identifier(fields.professionId);

      return id && profession ? { type: "job_unlock", requestId: id, professionId: profession } : null;
    }
    case "job_sell": {
      const id = requestId(fields);
      const item = identifier(fields.itemId);
      const count = fields.quantity === "all" ? "all" : quantity(fields.quantity);

      return id && item && count ? { type: "job_sell", requestId: id, itemId: item, quantity: count } : null;
    }
    case "job_view": {
      const profession = identifier(fields.professionId);

      return profession ? { type: "job_view", professionId: profession } : null;
    }
    case "job_move": {
      const action = parseJobAction(fields.action);

      return action ? { type: "job_move", action } : null;
    }
    default:
      return null;
  }
}
