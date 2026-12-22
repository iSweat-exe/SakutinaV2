import type { ActionKind, LimitKey, Trigger } from "./anti-nuke-types.ts";

export const WINDOW_MS = 60_000;
/** Un incident sans nouvel événement depuis ce délai est clos. */
export const QUIET_MS = 2 * 60_000;
/** La restauration attend que les suppressions aient fini d'arriver. */
export const SETTLE_MS = 5_000;
export const SNAPSHOT_EVERY_MS = 30 * 60_000;
/** Serveurs photographiés par passage : le travail d'un passage ne dépend pas du nombre de serveurs. */
export const SNAPSHOT_BATCH = 5;
export const SNAPSHOTS_KEPT = 3;
/** Au-delà, une photo ne garde plus les porteurs de rôles suivants. */
export const MAX_HOLDERS = 100_000;
/** Passé ce délai, un incident non réparé ne gèle plus les photos. */
export const FREEZE_MS = 7 * 86_400_000;
export const INCIDENT_RETENTION_MS = 90 * 86_400_000;
export const MAX_TRUSTED = 25;

const bit = (position: number) => 1n << BigInt(position);

/** Expulser, bannir, administrer, gérer salons, serveur, rôles ou webhooks, mentionner tout le monde. */
export const DANGEROUS_PERMISSIONS = bit(1) | bit(2) | bit(3) | bit(4) | bit(5) | bit(17) | bit(28) | bit(29);

export const isDangerous = (permissions: bigint): boolean => (permissions & DANGEROUS_PERMISSIONS) !== 0n;

export const LIMIT_OF: Readonly<Record<Trigger, LimitKey>> = {
  channels_deleted: "channels",
  channels_created: "channels",
  roles_deleted: "roles",
  roles_granted: "roles",
  members: "members",
  webhooks: "webhooks",
  bots: "bots",
};

/** Ce qu'une restauration doit réparer : tant qu'un de ces gestes n'est pas annulé, les photos restent gelées. */
export const DAMAGING: ReadonlySet<ActionKind> = new Set([
  "channel_delete",
  "role_delete",
  "role_permissions",
  "role_grant",
  "member_ban",
  "member_kick",
  "member_prune",
]);
