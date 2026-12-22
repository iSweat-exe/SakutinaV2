import type { RestoreParts, SnapshotChannel, SnapshotData, SnapshotRole } from "./anti-nuke-types.ts";

/** Ancien identifiant → identifiant du salon ou du rôle recréé à sa place. */
export type IdMap = ReadonlyMap<string, string>;

/** Suit la chaîne des recréations (un rôle recréé peut l'avoir été de nouveau). */
export function resolveId(map: IdMap, id: string): string {
  let current = id;

  for (let step = 0; step < 50; step += 1) {
    const next = map.get(current);

    if (next === undefined) {
      return current;
    }

    current = next;
  }

  return current;
}

export type CurrentState = Readonly<{
  roles: readonly Readonly<{ id: string; permissions: string }>[];
  channels: readonly Readonly<{ id: string; parentId: string | null; overwriteIds: readonly string[] }>[];
}>;

/** Ce que la restauration peut toucher : tout ce qui manque, ou seulement ce que l'incident a détruit ou changé. */
export type RestoreScope =
  | Readonly<{ full: true }>
  | Readonly<{
      full: false;
      deletedChannels: ReadonlySet<string>;
      deletedRoles: ReadonlySet<string>;
      changedRoles: ReadonlySet<string>;
    }>;

export type RestorePlan = Readonly<{
  /** Du plus bas au plus haut. */
  roles: readonly SnapshotRole[];
  /** Permissions à remettre sur des rôles toujours là (identifiant actuel). */
  permissions: readonly Readonly<{ id: string; permissions: string }>[];
  /** Les catégories d'abord. */
  channels: readonly SnapshotChannel[];
  /** Salons toujours là dont la catégorie a été supprimée : à replacer (identifiants de la photo pour la catégorie). */
  reparent: readonly Readonly<{ id: string; parentId: string }>[];
  /** Salons toujours là qui ont perdu la règle d'un rôle supprimé (Discord l'efface avec le rôle). */
  overwrites: readonly Readonly<{ id: string; roles: readonly Readonly<{ roleId: string; allow: string; deny: string }>[] }>[];
}>;

const CATEGORY = 4;

/**
 * Compare la photo à l'état actuel. Recalculé à chaque reprise : ce qui a déjà été recréé est retrouvé par `map`,
 * une restauration interrompue ne fait donc pas de doublon.
 */
export function planRestore(
  snapshot: SnapshotData,
  current: CurrentState,
  map: IdMap,
  parts: RestoreParts,
  scope: RestoreScope,
  /** Identifiant de @everyone : jamais recréé. */
  everyoneId: string,
): RestorePlan {
  const rolesNow = new Map(current.roles.map((role) => [role.id, role]));
  const channelsNow = new Map(current.channels.map((channel) => [channel.id, channel]));
  const missingRole = (role: SnapshotRole) => !rolesNow.has(resolveId(map, role.id));
  const missingChannel = (channel: SnapshotChannel) => !channelsNow.has(resolveId(map, channel.id));

  const roles = parts.roles
    ? snapshot.roles
        .filter((role) => !role.managed && role.id !== everyoneId && missingRole(role))
        .filter((role) => scope.full || scope.deletedRoles.has(role.id))
        .sort((a, b) => a.position - b.position)
    : [];

  const permissions = parts.roles
    ? snapshot.roles.flatMap((role) => {
        const now = rolesNow.get(resolveId(map, role.id));

        return now && !role.managed && now.permissions !== role.permissions && (scope.full || scope.changedRoles.has(role.id))
          ? [{ id: now.id, permissions: role.permissions }]
          : [];
      })
    : [];

  const channels = parts.channels
    ? snapshot.channels
        .filter((channel) => missingChannel(channel) && (scope.full || scope.deletedChannels.has(channel.id)))
        .sort((a, b) => Number(b.type === CATEGORY) - Number(a.type === CATEGORY) || a.position - b.position)
    : [];

  const recreatedChannels = new Set(channels.map((channel) => channel.id));
  const reparent = parts.channels
    ? snapshot.channels.flatMap((channel) => {
        const now = channelsNow.get(resolveId(map, channel.id));
        const parentId = channel.parentId;

        if (!now || parentId === null || now.parentId !== null) {
          return [];
        }

        // Only when the category itself disappeared: a channel moved out by hand stays where it is.
        return recreatedChannels.has(parentId) || resolveId(map, parentId) !== parentId ? [{ id: now.id, parentId }] : [];
      })
    : [];

  const recreatedRoles = new Set(
    snapshot.roles.filter((role) => roles.includes(role) || resolveId(map, role.id) !== role.id).map((role) => role.id),
  );
  const overwrites = parts.roles
    ? snapshot.channels.flatMap((channel) => {
        const now = channelsNow.get(resolveId(map, channel.id));

        if (!now) {
          return [];
        }

        const lost = channel.overwrites.filter(
          (overwrite) => recreatedRoles.has(overwrite.id) && !now.overwriteIds.includes(resolveId(map, overwrite.id)),
        );

        return lost.length > 0 ? [{ id: now.id, roles: lost.map(({ id, allow, deny }) => ({ roleId: id, allow, deny })) }] : [];
      })
    : [];

  return { roles, permissions, channels, reparent, overwrites };
}
