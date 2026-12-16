export type BugArea = "commands" | "economy" | "casino" | "professions" | "activity" | "panel" | "other";

export const BUG_AREAS: readonly BugArea[] = ["commands", "economy", "casino", "professions", "activity", "panel", "other"];

export type BugReport = Readonly<{
  id: string;
  guildId: string;
  userId: string;
  area: BugArea;
  title: string;
  description: string;
  steps: string | null;
  appVersion: string | null;
  createdAt: Date;
}>;

/** Persistance des rapports de bug. Le panneau les lit et change leur statut par les fonctions `panel_dev_*`, jamais ici. */
export interface BugStore {
  /**
   * Enregistre le rapport sauf si son auteur en a déjà envoyé `max` depuis `since` (une seule opération : deux envois
   * simultanés ne passent pas la limite). `false` si la limite est atteinte.
   */
  insertWithinLimit(report: BugReport, since: Date, max: number): Promise<boolean>;

  /** `/me forget` : tous les rapports de cette personne, sur tous les serveurs. */
  forget(userId: string): Promise<number>;

  /** Efface les rapports résolus avant `before` ; renvoie leur nombre. */
  purgeResolved(before: Date): Promise<number>;
}
