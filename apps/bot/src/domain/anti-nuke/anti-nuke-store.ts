import type {
  AntiNukeCommand,
  AntiNukeSettings,
  Incident,
  IncidentActor,
  IncidentLogEntry,
  NewSnapshot,
  NukeItem,
  RestoreJob,
  Snapshot,
  SnapshotHolder,
  SnapshotMemberOverwrite,
  StaffMember,
} from "./anti-nuke-types.ts";

export type IncidentPatch = Partial<Pick<Incident, "lastEventAt" | "stoppedAt" | "closedAt" | "resolvedAt">>;
export type RestorePatch = Partial<Pick<RestoreJob, "status" | "cursor" | "restoredChannels" | "restoredRoles" | "unbanned" | "failed">> & {
  finishedAt?: Date;
};

/** Persistance de l'anti-nuke. Tout est rangé par serveur. */
export interface AntiNukeStore {
  settings(guildId: string): Promise<AntiNukeSettings | null>;
  saveSettings(guildId: string, settings: AntiNukeSettings): Promise<void>;

  /** Serveurs protégés à photographier, les plus anciens d'abord ; les note comme tentés pour que chacun ait son tour. */
  dueGuilds(before: Date, limit: number, at: Date): Promise<readonly string[]>;
  setMissingPermissions(guildId: string, missing: readonly string[]): Promise<void>;
  /** La photo la plus récente, ou la plus récente prise avant `before`. */
  latestSnapshot(guildId: string, before?: Date): Promise<Snapshot | null>;
  findSnapshot(id: string): Promise<Snapshot | null>;
  addSnapshot(snapshot: NewSnapshot): Promise<void>;
  touchSnapshot(id: string, at: Date): Promise<void>;
  replaceStaff(guildId: string, staff: readonly StaffMember[]): Promise<void>;
  /** Ne garde que les `keep` dernières, et celles qu'un incident ou une restauration non terminés utilisent encore. */
  pruneSnapshots(guildId: string, keep: number): Promise<void>;
  /** Porteurs d'une photo, dans l'ordre (rôle, membre), après `after`. */
  holders(snapshotId: string, after: SnapshotHolder | null, limit: number): Promise<readonly SnapshotHolder[]>;
  memberOverwrites(snapshotId: string, channelId: string): Promise<readonly SnapshotMemberOverwrite[]>;

  openIncident(guildId: string): Promise<Incident | null>;
  /** `false` si un incident est déjà ouvert sur ce serveur. */
  createIncident(incident: Omit<Incident, "actors">): Promise<boolean>;
  updateIncident(id: string, patch: IncidentPatch): Promise<void>;
  addActor(incidentId: string, guildId: string, actor: IncidentActor): Promise<void>;
  addItems(incidentId: string, guildId: string, items: readonly NukeItem[]): Promise<void>;
  items(incidentId: string): Promise<readonly NukeItem[]>;
  /** Les gestes de tous les incidents non réparés d'un serveur : ce qu'une restauration manuelle annule aussi. */
  unresolvedItems(guildId: string): Promise<readonly NukeItem[]>;
  appendLog(incidentId: string, entry: IncidentLogEntry): Promise<void>;
  /** Incidents ouverts sans événement depuis `before`. */
  quietIncidents(before: Date, limit: number): Promise<readonly Incident[]>;
  findIncident(id: string): Promise<Incident | null>;
  /** Le dernier incident dont les dégâts ne sont pas réparés : une restauration manuelle s'y rattache. */
  unresolvedIncident(guildId: string): Promise<Incident | null>;
  /** Un incident ouvert, ou non réparé et ouvert depuis `since` : les photos attendent. */
  frozen(guildId: string, since: Date): Promise<boolean>;
  resolveIncidents(guildId: string, at: Date): Promise<void>;
  isVictim(guildId: string, memberId: string, since: Date): Promise<boolean>;

  addRestore(job: RestoreJob): Promise<void>;
  dueRestores(now: Date, limit: number): Promise<readonly RestoreJob[]>;
  hasUnfinishedRestore(guildId: string): Promise<boolean>;
  updateRestore(id: string, patch: RestorePatch): Promise<void>;
  idMap(guildId: string): Promise<ReadonlyMap<string, string>>;
  mapId(guildId: string, oldId: string, newId: string): Promise<void>;
  /** Réécrit les réglages du bot qui désignaient un salon ou un rôle supprimé. */
  remapReferences(guildId: string, oldId: string, newId: string): Promise<void>;

  pendingCommands(limit: number): Promise<readonly AntiNukeCommand[]>;
  finishCommand(id: string, status: "done" | "failed", at: Date, error?: string): Promise<void>;

  /** `/me forget` : photos, incidents et liste de confiance ne gardent plus rien de ce membre. */
  forget(guildId: string, memberId: string): Promise<void>;
  purge(now: Date): Promise<number>;
}
