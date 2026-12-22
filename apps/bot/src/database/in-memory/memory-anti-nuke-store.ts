import { INCIDENT_RETENTION_MS } from "@/domain/anti-nuke/anti-nuke-rules.ts";
import type { AntiNukeStore, IncidentPatch, RestorePatch } from "@/domain/anti-nuke/anti-nuke-store.ts";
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
} from "@/domain/anti-nuke/anti-nuke-types.ts";

type StoredIncident = Omit<Incident, "actors"> & { actors: IncidentActor[]; items: NukeItem[]; log: IncidentLogEntry[] };

const itemKey = (item: NukeItem) => `${item.kind}:${item.targetId}:${item.memberId ?? ""}`;

export class MemoryAntiNukeStore implements AntiNukeStore {
  private readonly settingsByGuild = new Map<string, AntiNukeSettings>();
  private readonly attempted = new Map<string, Date>();
  private snapshots: (Snapshot & { holders: SnapshotHolder[]; memberOverwrites: SnapshotMemberOverwrite[] })[] = [];
  private readonly staff = new Map<string, readonly StaffMember[]>();
  private incidents: StoredIncident[] = [];
  private restores: (RestoreJob & { finishedAt?: Date })[] = [];
  private readonly maps = new Map<string, Map<string, string>>();
  /** What the tests read back: the references rewritten after a restore. */
  readonly remapped: Readonly<{ guildId: string; oldId: string; newId: string }>[] = [];
  readonly commands: (AntiNukeCommand & { status: "pending" | "done" | "failed"; error?: string })[] = [];

  async settings(guildId: string): Promise<AntiNukeSettings | null> {
    return this.settingsByGuild.get(guildId) ?? null;
  }

  async saveSettings(guildId: string, settings: AntiNukeSettings): Promise<void> {
    this.settingsByGuild.set(guildId, settings);
  }

  async dueGuilds(before: Date, limit: number, at: Date): Promise<readonly string[]> {
    const due = [...this.settingsByGuild]
      .filter(([guildId, settings]) => settings.enabled && (this.attempted.get(guildId)?.getTime() ?? 0) < before.getTime())
      .map(([guildId]) => guildId)
      .sort((a, b) => (this.attempted.get(a)?.getTime() ?? 0) - (this.attempted.get(b)?.getTime() ?? 0))
      .slice(0, limit);

    for (const guildId of due) {
      this.attempted.set(guildId, at);
    }

    return due;
  }

  /** What the tests read back. */
  readonly missing = new Map<string, readonly string[]>();

  async setMissingPermissions(guildId: string, missing: readonly string[]): Promise<void> {
    this.missing.set(guildId, missing);
  }

  async latestSnapshot(guildId: string, before?: Date): Promise<Snapshot | null> {
    return (
      this.snapshots
        .filter((snapshot) => snapshot.guildId === guildId && (!before || snapshot.createdAt < before))
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null
    );
  }

  async findSnapshot(id: string): Promise<Snapshot | null> {
    return this.snapshots.find((snapshot) => snapshot.id === id) ?? null;
  }

  async addSnapshot({ holders, memberOverwrites, ...snapshot }: NewSnapshot): Promise<void> {
    this.snapshots.push({ ...snapshot, takenAt: snapshot.createdAt, holders: [...holders], memberOverwrites: [...memberOverwrites] });
  }

  async touchSnapshot(id: string, at: Date): Promise<void> {
    this.snapshots = this.snapshots.map((snapshot) => (snapshot.id === id ? { ...snapshot, takenAt: at } : snapshot));
  }

  async replaceStaff(guildId: string, staff: readonly StaffMember[]): Promise<void> {
    this.staff.set(guildId, staff);
  }

  async pruneSnapshots(guildId: string, keep: number): Promise<void> {
    const newest = this.snapshots
      .filter((snapshot) => snapshot.guildId === guildId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, keep)
      .map((snapshot) => snapshot.id);
    const pinned = new Set([
      ...newest,
      ...this.incidents.filter((incident) => incident.resolvedAt === null).map((incident) => incident.snapshotId),
      ...this.restores.filter((job) => job.status === "pending" || job.status === "running").map((job) => job.snapshotId),
    ]);

    this.snapshots = this.snapshots.filter((snapshot) => snapshot.guildId !== guildId || pinned.has(snapshot.id));
  }

  async holders(snapshotId: string, after: SnapshotHolder | null, limit: number): Promise<readonly SnapshotHolder[]> {
    const key = (holder: SnapshotHolder) => `${holder.roleId}\u0000${holder.memberId}`;

    return (this.snapshots.find((snapshot) => snapshot.id === snapshotId)?.holders ?? [])
      .filter((holder) => !after || key(holder) > key(after))
      .sort((a, b) => (key(a) < key(b) ? -1 : 1))
      .slice(0, limit);
  }

  async memberOverwrites(snapshotId: string, channelId: string): Promise<readonly SnapshotMemberOverwrite[]> {
    return (this.snapshots.find((snapshot) => snapshot.id === snapshotId)?.memberOverwrites ?? []).filter(
      (overwrite) => overwrite.channelId === channelId,
    );
  }

  async openIncident(guildId: string): Promise<Incident | null> {
    return this.incidents.find((incident) => incident.guildId === guildId && incident.closedAt === null) ?? null;
  }

  async findIncident(id: string): Promise<Incident | null> {
    return this.incidents.find((incident) => incident.id === id) ?? null;
  }

  async unresolvedIncident(guildId: string): Promise<Incident | null> {
    return (
      this.incidents
        .filter((incident) => incident.guildId === guildId && incident.resolvedAt === null)
        .sort((a, b) => b.openedAt.getTime() - a.openedAt.getTime())[0] ?? null
    );
  }

  async createIncident(incident: Omit<Incident, "actors">): Promise<boolean> {
    if (await this.openIncident(incident.guildId)) {
      return false;
    }

    this.incidents.push({ ...incident, actors: [], items: [], log: [] });
    return true;
  }

  private change(id: string, change: (incident: StoredIncident) => StoredIncident): void {
    this.incidents = this.incidents.map((incident) => (incident.id === id ? change(incident) : incident));
  }

  async updateIncident(id: string, patch: IncidentPatch): Promise<void> {
    this.change(id, (incident) => ({ ...incident, ...patch }));
  }

  async addActor(incidentId: string, _guildId: string, actor: IncidentActor): Promise<void> {
    this.change(incidentId, (incident) => ({ ...incident, actors: [...incident.actors, actor] }));
  }

  async addItems(incidentId: string, _guildId: string, items: readonly NukeItem[]): Promise<void> {
    this.change(incidentId, (incident) => {
      const known = new Set(incident.items.map(itemKey));
      const added = items
        .filter((item) => !known.has(itemKey(item)))
        .map(({ kind, targetId, memberId, name }) => ({ kind, targetId, memberId, name }));

      return { ...incident, items: [...incident.items, ...added] };
    });
  }

  async items(incidentId: string): Promise<readonly NukeItem[]> {
    return this.incidents.find((incident) => incident.id === incidentId)?.items ?? [];
  }

  async unresolvedItems(guildId: string): Promise<readonly NukeItem[]> {
    return this.incidents
      .filter((incident) => incident.guildId === guildId && incident.resolvedAt === null)
      .flatMap((incident) => incident.items);
  }

  async appendLog(incidentId: string, entry: IncidentLogEntry): Promise<void> {
    this.change(incidentId, (incident) => ({ ...incident, log: [...incident.log, entry] }));
  }

  async log(incidentId: string): Promise<readonly IncidentLogEntry[]> {
    return this.incidents.find((incident) => incident.id === incidentId)?.log ?? [];
  }

  async quietIncidents(before: Date, limit: number): Promise<readonly Incident[]> {
    return this.incidents.filter((incident) => incident.closedAt === null && incident.lastEventAt < before).slice(0, limit);
  }

  async frozen(guildId: string, since: Date): Promise<boolean> {
    return this.incidents.some(
      (incident) =>
        incident.guildId === guildId && (incident.closedAt === null || (incident.resolvedAt === null && incident.openedAt > since)),
    );
  }

  async resolveIncidents(guildId: string, at: Date): Promise<void> {
    this.incidents = this.incidents.map((incident) =>
      incident.guildId === guildId && incident.resolvedAt === null ? { ...incident, resolvedAt: at } : incident,
    );
  }

  async isVictim(guildId: string, memberId: string, since: Date): Promise<boolean> {
    return this.incidents.some(
      (incident) =>
        incident.guildId === guildId &&
        incident.openedAt > since &&
        incident.items.some((item) => item.kind === "member_ban" && item.memberId === memberId),
    );
  }

  async addRestore(job: RestoreJob): Promise<void> {
    this.restores.push(job);
  }

  async dueRestores(now: Date, limit: number): Promise<readonly RestoreJob[]> {
    return this.restores.filter((job) => (job.status === "pending" || job.status === "running") && job.notBefore <= now).slice(0, limit);
  }

  async hasUnfinishedRestore(guildId: string): Promise<boolean> {
    return this.restores.some((job) => job.guildId === guildId && (job.status === "pending" || job.status === "running"));
  }

  async updateRestore(id: string, patch: RestorePatch): Promise<void> {
    this.restores = this.restores.map((job) => (job.id === id ? { ...job, ...patch } : job));
  }

  /** Every restore job, for the tests. */
  restoreJobs(): readonly RestoreJob[] {
    return this.restores;
  }

  async idMap(guildId: string): Promise<ReadonlyMap<string, string>> {
    return new Map(this.maps.get(guildId));
  }

  async mapId(guildId: string, oldId: string, newId: string): Promise<void> {
    const map = this.maps.get(guildId) ?? new Map<string, string>();
    map.set(oldId, newId);
    this.maps.set(guildId, map);
  }

  async remapReferences(guildId: string, oldId: string, newId: string): Promise<void> {
    this.remapped.push({ guildId, oldId, newId });
  }

  async addCommand(command: AntiNukeCommand): Promise<void> {
    this.commands.push({ ...command, status: "pending" });
  }

  async pendingCommands(limit: number): Promise<readonly AntiNukeCommand[]> {
    return this.commands.filter((command) => command.status === "pending").slice(0, limit);
  }

  async finishCommand(id: string, status: "done" | "failed", _at: Date, error?: string): Promise<void> {
    const command = this.commands.find((entry) => entry.id === id);

    if (command) {
      command.status = status;
      command.error = error;
    }
  }

  async forget(guildId: string, memberId: string): Promise<void> {
    this.snapshots = this.snapshots.map((snapshot) =>
      snapshot.guildId === guildId
        ? {
            ...snapshot,
            holders: snapshot.holders.filter((holder) => holder.memberId !== memberId),
            memberOverwrites: snapshot.memberOverwrites.filter((overwrite) => overwrite.memberId !== memberId),
          }
        : snapshot,
    );
    this.staff.set(
      guildId,
      (this.staff.get(guildId) ?? []).filter((member) => member.memberId !== memberId),
    );
    this.incidents = this.incidents.map((incident) =>
      incident.guildId === guildId
        ? {
            ...incident,
            items: incident.items.filter((item) => item.memberId !== memberId),
            actors: incident.actors.map((actor) => (actor.actorId === memberId ? { ...actor, actorId: null, name: null } : actor)),
          }
        : incident,
    );

    const settings = this.settingsByGuild.get(guildId);

    if (settings) {
      this.settingsByGuild.set(guildId, { ...settings, trustedIds: settings.trustedIds.filter((id) => id !== memberId) });
    }
  }

  async purge(now: Date): Promise<number> {
    const before = new Date(now.getTime() - INCIDENT_RETENTION_MS);
    const kept = this.incidents.filter((incident) => incident.openedAt >= before);
    const removed = this.incidents.length - kept.length;
    this.incidents = kept;

    return removed;
  }
}
