import type { ClientMessage, Reaction } from "@sakutina/activity-protocol";

const REACTIONS: readonly Reaction[] = ["🔥", "😂", "😭", "👏", "💀", "🤑"];

/** Anything that is not exactly an expected intent is dropped (`null`); extra fields never reach the room. */
export function parseClientMessage(raw: string): ClientMessage | null {
  let value: unknown;

  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }

  if (typeof value !== "object" || value === null) return null;

  const { type, slot, id, amount, game, emoji, bets, bet, memberId, dir, to } = value as {
    dir?: unknown;
    slot?: unknown;
    id?: unknown;
    to?: unknown;
    type?: unknown;
    bet?: unknown;
    amount?: unknown;
    game?: unknown;
    emoji?: unknown;
    bets?: unknown;
    memberId?: unknown;
  };

  switch (type) {
    case "sit":
    case "leave":
    case "hit":
    case "stand":
    case "double":
    case "unvote":
    case "roulette_unready":
    case "dice_unready":
    case "poker_leave":
    case "poker_fold":
    case "poker_call":
    case "enter":
    case "back":
      return { type };
    case "watch":
      if (memberId === undefined) return { type };

      return typeof memberId === "string" && memberId.length > 0 && memberId.length <= 32 ? { type, memberId } : null;
    case "solo":
    case "vote":
      return game === "blackjack" || game === "roulette" || game === "slots" || game === "snake" || game === "poker" || game === "dice"
        ? { type, game }
        : null;
    case "snake_unready":
    case "snake_use":
    case "snake_again":
      return { type };
    case "snake_ready":
      return typeof bet === "number" && Number.isSafeInteger(bet) ? { type, bet } : null;
    case "snake_dir":
      return dir === 0 || dir === 1 || dir === 2 || dir === 3 ? { type, dir } : null;
    case "slots_spin":
      return typeof bet === "number" && Number.isSafeInteger(bet) ? { type, bet } : null;
    case "roulette_ready":
    case "dice_ready": {
      if (typeof bets !== "object" || bets === null || Array.isArray(bets)) return null;

      const slip: Record<string, number> = {};

      for (const [key, value] of Object.entries(bets)) {
        if (typeof value !== "number") return null;

        slip[key] = value;
      }

      return { type, bets: slip };
    }
    case "poker_sit":
      return typeof amount === "number" && Number.isSafeInteger(amount) ? { type, amount } : null;
    case "poker_raise":
      return typeof to === "number" && Number.isSafeInteger(to) ? { type, to } : null;
    case "buy_cosmetic":
      return typeof slot === "string" && typeof id === "string" && slot.length <= 16 && id.length <= 32 ? { type, slot, id } : null;
    case "equip": {
      const look = (value as { look?: unknown }).look;

      if (typeof look !== "object" || look === null) return null;

      const entries = Object.entries(look).slice(0, 8);

      if (entries.some(([key, value]) => typeof value !== "string" || key.length > 16 || value.length > 32)) return null;

      return { type, look: Object.fromEntries(entries) as Record<string, string> };
    }
    case "react":
      return typeof emoji === "string" && (REACTIONS as readonly string[]).includes(emoji) ? { type, emoji: emoji as Reaction } : null;
    case "bet":
      return typeof amount === "number" && Number.isSafeInteger(amount) ? { type, amount } : null;
    default:
      return null;
  }
}
