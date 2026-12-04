import type { Marriage, SocialAction, SocialSettings } from "@/domain/social/social-types.ts";

/** Persistance du Social. Les réglages, actions fermées et GIF s'écrivent depuis le panneau (fonctions `panel_set_social_*`). */
export interface SocialStore {
  settings(guildId: string): Promise<SocialSettings>;

  /** Actions que le panneau a fermées sur ce serveur. */
  closedActions(guildId: string): Promise<ReadonlySet<SocialAction>>;

  /** GIF ajoutés par l'administrateur pour cette action. */
  customGifs(guildId: string, action: SocialAction): Promise<readonly string[]>;

  /** « `memberId` a reçu `action` » une fois de plus ; renvoie son nouveau total dans cette portée (serveur ou `dm:<salon>`). */
  increment(scope: string, memberId: string, action: SocialAction): Promise<number>;

  marriageOf(memberId: string): Promise<Marriage | null>;

  /**
   * Marie deux membres, atomiquement : si l'un des deux l'est déjà (y compris par une demande concurrente), rien n'est écrit
   * et `SocialError("already_married")` (le premier) ou `("target_married")` (le second) est levée.
   */
  marry(first: string, second: string, at: Date): Promise<Marriage>;

  /** Dissout le mariage de ce membre ; `null` s'il n'était pas marié. */
  divorce(memberId: string): Promise<Marriage | null>;

  /** `/me forget` : ses compteurs sur ce serveur et son mariage (global). */
  forget(guildId: string, memberId: string): Promise<void>;

  /** `/me forget` : ses compteurs de toutes les conversations privées (portées `dm:<salon>`). */
  forgetDirectMessages(memberId: string): Promise<void>;
}
