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

  const { type, amount, game, emoji } = value as { type?: unknown; amount?: unknown; game?: unknown; emoji?: unknown };

  switch (type) {
    case "sit":
    case "leave":
    case "hit":
    case "stand":
    case "double":
    case "unvote":
    case "enter":
    case "back":
      return { type };
    case "vote":
      return game === "blackjack" ? { type, game } : null;
    case "react":
      return typeof emoji === "string" && (REACTIONS as readonly string[]).includes(emoji) ? { type, emoji: emoji as Reaction } : null;
    case "bet":
      return typeof amount === "number" && Number.isSafeInteger(amount) ? { type, amount } : null;
    default:
      return null;
  }
}
