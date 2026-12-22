export type SanctionKind = "mute" | "ban";

/** `moderatorId` des sanctions de l'auto-modération (ce n'est pas un identifiant Discord). */
export const AUTOMOD_ACTOR = "sakutina";

/**
 * Un mute ou un bannissement et son état. Un mute est actif tant qu'il n'est ni levé ni échu ; un bannissement tant qu'il n'est
 * pas levé : un bannissement temporaire échu reste actif jusqu'à ce que le bot l'ait réellement levé sur Discord.
 */
export type Sanction = Readonly<{
  id: number;
  guildId: string;
  memberId: string;
  kind: SanctionKind;
  /** `null` : posée dans Discord (auteur inconnu) ; {@link AUTOMOD_ACTOR} : auto-modération. */
  moderatorId: string | null;
  reason: string;
  createdAt: Date;
  /** Fin d'un mute ou d'un bannissement temporaire ; `null` pour un bannissement permanent. */
  endsAt: Date | null;
  revokedAt: Date | null;
  revokedBy: string | null;
}>;

export type NewSanction = Omit<Sanction, "id" | "revokedAt" | "revokedBy">;

/** A temporary ban past its end, to lift on Discord. */
export type ExpiredBan = Readonly<{
  id: number;
  guildId: string;
  memberId: string;
  endsAt: Date;
  /** The reason the ban was recorded with: Discord's reason must still carry it for the ban to be ours. */
  reason: string;
  /** Failed attempts so far. */
  attempts: number;
}>;

export type ScheduledStatus = "pending" | "running" | "done" | "failed" | "skipped" | "cancelled";

/** A mute or a ban to apply at `startsAt`, asked by a command or by the panel. */
export type ScheduledSanction = Readonly<{
  id: number;
  guildId: string;
  memberId: string;
  kind: SanctionKind;
  reason: string;
  /** Discord id of who asked: the hierarchy is checked again with their roles when it is applied. */
  requestedBy: string;
  source: "command" | "panel";
  deleteDays: number;
  requestedAt: Date;
  startsAt: Date;
  /** Planned end, fixed when asked: a late start shortens the sanction instead of shifting it. `null`: permanent ban. */
  endsAt: Date | null;
  status: ScheduledStatus;
  attempts: number;
  error: string | null;
}>;

export type NewScheduledSanction = Omit<ScheduledSanction, "id" | "status" | "attempts" | "error">;

type CommandBase = Readonly<{
  id: string;
  guildId: string;
  /** Identifiant Discord de l'administrateur qui l'a demandé. */
  requestedBy: string;
}>;

/**
 * Une action demandée depuis le panneau et à exécuter sur Discord : lever une sanction (page Moderation), ou
 * bannir un compte (page Phaethon).
 */
export type SanctionCommand =
  | (CommandBase & Readonly<{ action: "revoke"; sanctionId: number }>)
  | (CommandBase & Readonly<{ action: "ban"; memberId: string; reason: string }>);

/** What the database knows of someone's right to sanction from the panel; Discord permissions are read live. */
export type PanelGrant = Readonly<{
  /** Added by hand to the panel's administrators. */
  manual: boolean;
  /** Restricted away from managing moderation. */
  blocked: boolean;
}>;

/** Persistance des sanctions actives et de la file de demandes du panneau. */
export interface SanctionStore {
  /** Ajoute une sanction ; une sanction active du même type sur ce membre est d'abord close. */
  add(sanction: NewSanction): Promise<Sanction>;

  /** Clôt les sanctions actives de ce type sur ce membre ; renvoie leur nombre. */
  close(guildId: string, memberId: string, kind: SanctionKind, at: Date, by: string | null): Promise<number>;

  find(id: number): Promise<Sanction | null>;

  hasActive(guildId: string, memberId: string, kind: SanctionKind, now: Date): Promise<boolean>;

  /** Efface les sanctions de ce type posées sur ce membre depuis `since` (victime d'une attaque annulée). */
  discard(guildId: string, memberId: string, kind: SanctionKind, since: Date): Promise<number>;

  /** Supprime les sanctions closées ou échues avant `before` ; renvoie leur nombre. */
  purgeClosedBefore(before: Date): Promise<number>;

  /** Demande de levée (le panneau l'écrit en SQL ; ici pour les tests et le mode mémoire). */
  enqueueCommand(guildId: string, sanctionId: number, requestedBy: string): Promise<void>;

  /** Demande de bannissement (le panneau l'écrit en SQL avec `panel_request_ban` ; ici pour les tests). */
  enqueueBan(guildId: string, memberId: string, reason: string, requestedBy: string): Promise<void>;

  /** Demandes en attente, plus anciennes d'abord. */
  pendingCommands(limit: number): Promise<readonly SanctionCommand[]>;

  finishCommand(id: string, status: "done" | "failed", at: Date, error?: string): Promise<void>;

  /** Temporary bans past their end, not lifted yet and due for an attempt, oldest end first. */
  expiredBans(now: Date, limit: number): Promise<readonly ExpiredBan[]>;

  /** Notes a failed attempt to lift an expired ban, and when to try again. */
  postponeLift(id: number, attempts: number, after: Date): Promise<void>;

  /** Reasons of the temporary bans recorded for a member, lifted or replaced ones included. */
  temporaryBanReasons(guildId: string, memberId: string): Promise<readonly string[]>;

  /** An expired ban that someone else has since re-issued on Discord: it becomes theirs, and permanent. */
  adoptReissued(id: number, reason: string): Promise<void>;

  panelGrant(guildId: string, discordId: string): Promise<PanelGrant>;

  /** Cancels everything a person has waiting on a server, including what is being applied; returns how many. */
  cancelScheduledBy(guildId: string, requestedBy: string, at: Date): Promise<number>;

  schedule(sanction: NewScheduledSanction): Promise<ScheduledSanction>;

  /** The sanctions still waiting to be applied on a server, soonest first. */
  scheduledOf(guildId: string, limit: number): Promise<readonly ScheduledSanction[]>;

  /** Cancels a sanction still waiting; `null` when there is none with this id on this server. */
  cancelScheduled(guildId: string, id: number, at: Date): Promise<ScheduledSanction | null>;

  /**
   * Reserves the sanctions due now until `until` and counts the attempt. A reservation left behind by a process that died
   * is taken again once it has expired.
   */
  claimDue(now: Date, until: Date, limit: number): Promise<readonly ScheduledSanction[]>;

  finishScheduled(id: number, status: "done" | "failed" | "skipped", at: Date, error?: string): Promise<void>;

  /** Puts a reserved sanction back to waiting; one cancelled in the meantime stays cancelled. */
  retryScheduled(id: number, after: Date, error: string): Promise<void>;

  /** Erases the processed scheduled sanctions of a member; the ones still waiting are kept, like active sanctions. */
  forgetProcessed(guildId: string, memberId: string): Promise<void>;
}
