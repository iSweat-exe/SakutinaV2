import type { ProgressEventInput, ProgressSettings, XpSource } from "@/domain/progress/progress-types.ts";

/** Persistance de la progression. Les réglages s'écrivent depuis le panneau ; le bot les lit et tient le reste. */
export interface ProgressStore {
  settings(guildId: string): Promise<ProgressSettings>;

  /** Ajoute de l'XP (plafonnée), la compte dans l'heure et la source, et renvoie le total. */
  gainXp(guildId: string, memberId: string, amount: number, source: XpSource, at: Date): Promise<number>;

  /**
   * Marque les niveaux jusqu'à `level` comme récompensés et renvoie le niveau récompensé jusque-là ; si `level` ne
   * dépasse pas ce niveau, ne change rien et renvoie `level` (rien à payer). Atomique : un niveau ne paie qu'une fois.
   */
  claimLevels(guildId: string, memberId: string, level: number): Promise<number>;

  /**
   * Réserve jusqu'à `wanted` pièces sur le budget du jour (`day`, `AAAA-MM-JJ`) et renvoie ce qui est accordé. Le
   * budget du jour est fixé à `budgetIfNew` à la première demande du jour.
   */
  claimBudget(guildId: string, day: string, wanted: number, budgetIfNew: number): Promise<number>;

  /** Ajoute un événement à la chronologie du membre. */
  record(event: ProgressEventInput): Promise<void>;

  /** `/me forget` : tout ce que la progression garde de ce membre sur ce serveur. */
  forget(guildId: string, memberId: string): Promise<void>;

  /** Purge de rétention : l'XP par heure d'avant `before` et les budgets d'avant `before`. */
  purgeExpired(before: Date): Promise<number>;
}
