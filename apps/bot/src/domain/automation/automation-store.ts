import type { Automation, PendingRun } from "./automation-types.ts";

/** Stockage des automatisations. Le graphe est écrit (et validé) par le panneau ; le bot lit, exécute et tient les comptes. */
export interface AutomationStore {
  /** Les automatisations actives de ce serveur pour ce déclencheur (25 au plus). */
  enabledFor(guildId: string, kind: string): Promise<readonly Automation[]>;
  /** Une automatisation active par identifiant (reprise après un délai). */
  enabledById(ids: readonly string[]): Promise<readonly Automation[]>;
  /**
   * Prend les `schedule` échues (`limit` au plus, les plus anciennes d'abord) et avance leur prochaine échéance : un redémarrage
   * ou un autre processus ne les rejoue pas, et un arrêt long ne donne qu'une exécution, pas un rattrapage.
   */
  claimDueSchedules(now: Date, limit: number): Promise<readonly Automation[]>;
  /** Ajoute une exécution en attente sauf si le serveur en a déjà `cap` ; `false` si elle est refusée. */
  addRun(run: PendingRun, cap: number): Promise<boolean>;
  /** Retire et renvoie les exécutions échues (`limit` au plus). */
  claimDueRuns(now: Date, limit: number): Promise<readonly PendingRun[]>;
  /** Compte les exécutions par automatisation et note la dernière. */
  addStats(entries: readonly Readonly<{ id: string; runs: number; at: Date }>[]): Promise<void>;
  /** `/me forget` : les exécutions en attente de ce membre. */
  forgetMember(guildId: string, memberId: string): Promise<number>;
  /** Efface les exécutions dont l'échéance est antérieure à `before` (bot arrêté trop longtemps). */
  purgeRuns(before: Date): Promise<number>;
}
