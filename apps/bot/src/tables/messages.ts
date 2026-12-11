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

  const { type, amount, game, emoji, bets, bet, memberId } = value as { type?: unknown; bet?: unknown; amount?: unknown; game?: unknown; emoji?: unknown; bets?: unknown; memberId?: unknown };

  switch (type) {
    case "sit":
    case "leave":
    case "hit":
    case "stand":
    case "double":
    case "unvote":
    case "roulette_unready":
    case "enter":
    case "back":
      return { type };
    case "watch":
      if (memberId === undefined) return { type };

      return typeof memberId === "string" && memberId.length > 0 && memberId.length <= 32 ? { type, memberId } : null;
    case "solo":
    case "vote":
      return game === "blackjack" || game === "roulette" || game === "slots" ? { type, game } : null;
    case "slots_spin":
      return typeof bet === "number" && Number.isSafeInteger(bet) ? { type, bet } : null;
    case "roulette_ready": {
      if (typeof bets !== "object" || bets === null || Array.isArray(bets)) return null;

      const slip: Record<string, number> = {};

      for (const [key, value] of Object.entries(bets)) {
        if (typeof value !== "number") return null;

        slip[key] = value;
      }

      return { type, bets: slip };
    }
    case "react":
      return typeof emoji === "string" && (REACTIONS as readonly string[]).includes(emoji) ? { type, emoji: emoji as Reaction } : null;
    case "bet":
      return typeof amount === "number" && Number.isSafeInteger(amount) ? { type, amount } : null;
    default:
      return null;
  }
}
