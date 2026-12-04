import type { CountKind, Marriage, MemberCounts, RankedMember, SocialAction, SocialSettings } from "@/domain/social/social-types.ts";

/** Persistance du Social. Les réglages, actions fermées et GIF s'écrivent depuis le panneau (fonctions `panel_set_social_*`). */
export interface SocialStore {
  settings(guildId: string): Promise<SocialSettings>;

  /** Actions que le panneau a fermées sur ce serveur. */
  closedActions(guildId: string): Promise<ReadonlySet<SocialAction>>;

  /** GIF ajoutés par l'administrateur pour cette action. */
  customGifs(guildId: string, action: SocialAction): Promise<readonly string[]>;

  /** « `memberId` a reçu `action` » une fois de plus ; renvoie son nouveau total dans cette portée (serveur ou `dm:<salon>`). */
  increment(scope: string, memberId: string, action: SocialAction): Promise<number>;

  /** « `memberId` a fait `action` » une fois de plus ; renvoie son nouveau total dans cette portée. */
  incrementGiven(scope: string, memberId: string, action: SocialAction): Promise<number>;

  /** Ce que ce membre a reçu et fait dans cette portée. */
  counts(scope: string, memberId: string): Promise<MemberCounts>;

  /** Les membres de cette portée qui ont le plus reçu (ou fait), toutes actions ou une seule ; les plus hauts d'abord. */
  ranking(scope: string, kind: CountKind, action: SocialAction | null, limit: number): Promise<readonly RankedMember[]>;

  /** Ce membre a-t-il désactivé les interactions envers lui ? (réglage global) */
  isOptedOut(memberId: string): Promise<boolean>;

  setOptedOut(memberId: string, optedOut: boolean): Promise<void>;

  /** `blockerId` a-t-il bloqué `blockedId` ? */
  hasBlocked(blockerId: string, blockedId: string): Promise<boolean>;

  /** Les personnes que ce membre a bloquées, de la plus récente à la plus ancienne. */
  blockedBy(blockerId: string): Promise<readonly string[]>;

  /** Bloque ; `false` si c'était déjà le cas. */
  block(blockerId: string, blockedId: string): Promise<boolean>;

  /** Débloque ; `false` si la personne n'était pas bloquée. */
  unblock(blockerId: string, blockedId: string): Promise<boolean>;

  marriageOf(memberId: string): Promise<Marriage | null>;

  /** Mariages dont l'anniversaire de `year` n'a pas encore été souhaité (le service filtre sur la date). */
  marriagesToCelebrate(year: number): Promise<readonly Marriage[]>;

  /** Note que l'anniversaire de `year` a été souhaité à ce mariage. */
  markCelebrated(marriageId: string, year: number): Promise<void>;

  /**
   * Marie deux membres, atomiquement : si l'un des deux l'est déjà (y compris par une demande concurrente), rien n'est écrit
   * et `SocialError("already_married")` (le premier) ou `("target_married")` (le second) est levée.
   */
  marry(first: string, second: string, at: Date): Promise<Marriage>;

  /** Dissout le mariage de ce membre ; `null` s'il n'était pas marié. */
  divorce(memberId: string): Promise<Marriage | null>;

  /** `/me forget` : ses compteurs (reçus et donnés) sur ce serveur, son mariage, son refus et ses blocages (globaux). */
  forget(guildId: string, memberId: string): Promise<void>;

  /** `/me forget` : ses compteurs (reçus et donnés) de toutes les conversations privées (portées `dm:<salon>`). */
  forgetDirectMessages(memberId: string): Promise<void>;
}
