/** Pourquoi une suggestion est refusée : le service lève, la commande traduit en message. */
export type CommunityErrorCode = "suggestions_off" | "cooldown";

export class CommunityError extends Error {
  constructor(
    readonly code: CommunityErrorCode,
    /** Pour `cooldown` : dans combien de millisecondes on peut réessayer. */
    readonly retryAfterMs = 0,
  ) {
    super(code);
    this.name = "CommunityError";
  }
}
