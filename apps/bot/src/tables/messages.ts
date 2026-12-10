import type { ClientMessage } from "@sakutina/activity-protocol";

/** Lit un message reçu d'un client ; tout ce qui n'a pas exactement la forme attendue est ignoré (`null`). */
export function parseClientMessage(raw: string): ClientMessage | null {
  let value: unknown;

  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }

  if (typeof value !== "object" || value === null) return null;

  const { type, amount } = value as { type?: unknown; amount?: unknown };

  switch (type) {
    case "sit":
    case "leave":
    case "hit":
    case "stand":
    case "double":
      return { type };
    case "bet":
      return typeof amount === "number" && Number.isSafeInteger(amount) ? { type, amount } : null;
    default:
      return null;
  }
}
