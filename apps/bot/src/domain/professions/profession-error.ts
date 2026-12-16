export type ProfessionErrorCode =
  | "unknown_profession"
  | "unknown_item"
  | "not_unlocked"
  | "already_unlocked"
  | "level_required"
  | "not_enough_items"
  | "invalid_quantity"
  /** La réserve du serveur ne peut pas payer cette vente d'un seul coup. */
  | "payout_limit"
  | "no_free_plot"
  | "no_seeds"
  | "nothing_ready"
  | "no_bait"
  | "cast_active"
  | "cooldown"
  | "unknown_crop";

/** Refus métier attendu (pas un bug) : rien n'est écrit quand elle est levée. */
export class ProfessionError extends Error {
  constructor(
    readonly code: ProfessionErrorCode,
    readonly details: Readonly<{
      remainingMs?: number;
      level?: number;
      available?: number;
      max?: number;
      professionId?: string;
      itemId?: string;
    }> = {},
  ) {
    super(code);
    this.name = "ProfessionError";
  }
}
