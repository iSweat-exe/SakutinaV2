/** Anti-nuke : les réglages d'un serveur, ce que le bot observe, ce qu'il photographie et ce qu'il remet en place. */

export const LIMIT_KEYS = ["channels", "roles", "members", "webhooks", "bots"] as const;
export type LimitKey = (typeof LIMIT_KEYS)[number];

export type ResponseMode = "strip" | "ban";

/** Ce qu'une restauration remet en place ; chaque partie a son interrupteur dans le panneau. */
export type RestoreParts = Readonly<{ channels: boolean; roles: boolean; bans: boolean; server: boolean }>;

export type AntiNukeSettings = Readonly<{
  enabled: boolean;
  response: ResponseMode;
  autoRestore: boolean;
  parts: RestoreParts;
  limits: Readonly<Record<LimitKey, number>>;
  /** Comptes jamais arrêtés, en plus du propriétaire du serveur et du bot. */
  trustedIds: readonly string[];
}>;

export const DEFAULT_ANTI_NUKE: AntiNukeSettings = {
  enabled: false,
  response: "strip",
  autoRestore: true,
  parts: { channels: true, roles: true, bans: true, server: false },
  limits: { channels: 3, roles: 3, members: 5, webhooks: 3, bots: 1 },
  trustedIds: [],
};

/** La limite dépassée qui a déclenché l'arrêt. */
export const TRIGGERS = ["channels_deleted", "channels_created", "roles_deleted", "roles_granted", "members", "webhooks", "bots"] as const;
export type Trigger = (typeof TRIGGERS)[number];

export const ACTION_KINDS = [
  "channel_delete",
  "channel_create",
  "role_delete",
  "role_create",
  "role_permissions",
  "role_grant",
  "member_ban",
  "member_kick",
  "member_prune",
  "webhook_create",
  "bot_add",
] as const;
export type ActionKind = (typeof ACTION_KINDS)[number];

/** Une chose faite à un serveur, telle que l'anti-nuke la garde (identifiants et noms de salons ou de rôles). */
export type NukeItem = Readonly<{
  kind: ActionKind;
  /** Salon, rôle, webhook ou compte visé ; pour un rôle donné à un membre, le rôle. */
  targetId: string;
  /** Le membre concerné (banni, expulsé, qui a reçu le rôle, bot ajouté). */
  memberId: string | null;
  name: string | null;
}>;

export type NukeAction = NukeItem &
  Readonly<{
    /** La limite que cette action fait avancer ; `null` : gardée pour la restauration sans être comptée. */
    trigger: Trigger | null;
    /** Combien elle compte (une purge en retire plusieurs d'un coup). */
    weight: number;
    at: Date;
  }>;

export type SnapshotRole = Readonly<{
  id: string;
  name: string;
  color: number;
  permissions: string;
  position: number;
  hoist: boolean;
  mentionable: boolean;
  /** Rôle d'intégration (bot, boost) : Discord ne permet pas de le recréer. */
  managed: boolean;
}>;

export type SnapshotOverwrite = Readonly<{ id: string; allow: string; deny: string }>;

export type SnapshotChannel = Readonly<{
  id: string;
  name: string;
  type: number;
  parentId: string | null;
  position: number;
  topic: string | null;
  nsfw: boolean;
  rateLimit: number;
  bitrate: number | null;
  userLimit: number | null;
  /** Permissions des rôles seulement : celles des membres sont gardées à part, pour pouvoir être effacées. */
  overwrites: readonly SnapshotOverwrite[];
}>;

export type SnapshotServer = Readonly<{
  name: string;
  iconHash: string | null;
  /** L'image en base64 : l'ancienne adresse de Discord ne reste pas valable. */
  iconData: string | null;
  verificationLevel: number;
}>;

export type SnapshotData = Readonly<{
  server: SnapshotServer;
  roles: readonly SnapshotRole[];
  channels: readonly SnapshotChannel[];
}>;

export type SnapshotHolder = Readonly<{ roleId: string; memberId: string }>;
export type SnapshotMemberOverwrite = Readonly<{ channelId: string; memberId: string; allow: string; deny: string }>;
/** Les comptes qu'il a un sens de mettre en confiance : bots et porteurs de permissions dangereuses. */
export type StaffMember = Readonly<{ memberId: string; name: string; bot: boolean }>;

export type Snapshot = Readonly<{
  id: string;
  guildId: string;
  createdAt: Date;
  /** Dernière fois que le serveur a été trouvé identique à cette photo. */
  takenAt: Date;
  hash: string;
  channelCount: number;
  roleCount: number;
  data: SnapshotData;
}>;

export type NewSnapshot = Omit<Snapshot, "takenAt"> &
  Readonly<{
    holders: readonly SnapshotHolder[];
    memberOverwrites: readonly SnapshotMemberOverwrite[];
  }>;

export type StopOutcome = "roles_removed" | "banned" | "neutralised" | "kicked" | "gone" | "failed";

export type IncidentActor = Readonly<{
  /** `null` après un `/me forget`. */
  actorId: string | null;
  name: string | null;
  bot: boolean;
  outcome: StopOutcome;
}>;

export type Incident = Readonly<{
  id: string;
  guildId: string;
  trigger: Trigger;
  openedAt: Date;
  stoppedAt: Date;
  lastEventAt: Date;
  closedAt: Date | null;
  /** Les dégâts sont réparés (ou le propriétaire a photographié l'état actuel) : les photos reprennent. */
  resolvedAt: Date | null;
  snapshotId: string | null;
  actors: readonly IncidentActor[];
}>;

export type IncidentLogEntry = Readonly<{
  at: Date;
  code: "limit" | "response" | "restore_started" | "restored" | "alerted" | "nothing_to_restore";
  data?: Readonly<Record<string, string | number | boolean>>;
}>;

export type RestoreJob = Readonly<{
  id: string;
  guildId: string;
  incidentId: string | null;
  snapshotId: string;
  requestedBy: string | null;
  /** `true` : tout ce qui manque depuis la photo ; `false` : seulement ce que l'incident a touché. */
  full: boolean;
  parts: RestoreParts;
  status: "pending" | "running" | "done" | "failed";
  /** Dernier porteur de rôle traité (`rôle:membre`) : un redémarrage reprend là. */
  cursor: string | null;
  restoredChannels: number;
  restoredRoles: number;
  unbanned: number;
  failed: number;
  notBefore: Date;
  createdAt: Date;
}>;

export type AntiNukeCommand = Readonly<{
  id: string;
  guildId: string;
  action: "snapshot" | "restore";
  requestedBy: string;
}>;
