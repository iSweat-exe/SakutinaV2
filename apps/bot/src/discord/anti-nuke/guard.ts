import { PermissionFlagsBits, type Client, type Guild, type GuildAuditLogsEntry } from "discord.js";

import type { ChannelPoster } from "@/discord/alerts/alert-poster.ts";
import { messages } from "@/discord/messages.ts";
import type { Panel } from "@/discord/ui/panels.ts";
import { post as sendPanel } from "@/discord/ui/replies.ts";
import type { AntiNukeService, Observation } from "@/domain/anti-nuke/anti-nuke-service.ts";
import { DAMAGING, QUIET_MS, SETTLE_MS, SNAPSHOT_BATCH, SNAPSHOT_EVERY_MS, SNAPSHOTS_KEPT } from "@/domain/anti-nuke/anti-nuke-rules.ts";
import type { AntiNukeSettings, Incident, NukeAction, NukeItem, RestoreJob } from "@/domain/anti-nuke/anti-nuke-types.ts";
import type { AuditAction, AuditLog } from "@/domain/audit/audit-event.ts";
import type { SanctionService } from "@/domain/moderation/sanction-service.ts";
import type { VerificationService } from "@/domain/verification/verification-service.ts";
import { fetchBytes } from "@/shared/fetch-bytes.ts";
import { logger } from "@/shared/logger.ts";
import { actionsOf } from "./audit-actions.ts";
import { captureGuild, type FetchIcon } from "./capture.ts";
import { alertPanel, restoredPanel } from "./panels.ts";
import { runRestore } from "./restore.ts";
import { stopActor } from "./stop.ts";

/** Gateway events caused by the restore keep arriving for a moment after it is done. */
const RESTORE_ECHO_MS = 15_000;
const SNAPSHOT_PASS_MS = 60_000;
const MAX_PARALLEL_RESTORES = 3;
/** Only ban events still on their way belong to the attack: a later ban of the same member is a real one. */
const VICTIM_MS = 10 * 60_000;

/** Sans elles, l'anti-nuke ne voit rien ou ne peut pas agir ; le panneau affiche celles qui manquent. */
const NEEDED = [
  ["View Audit Log", PermissionFlagsBits.ViewAuditLog],
  ["Manage Roles", PermissionFlagsBits.ManageRoles],
  ["Manage Channels", PermissionFlagsBits.ManageChannels],
  ["Manage Webhooks", PermissionFlagsBits.ManageWebhooks],
  ["Ban Members", PermissionFlagsBits.BanMembers],
] as const;

type Dependencies = Readonly<{
  client: Client;
  service: AntiNukeService;
  sanctionService: SanctionService;
  verificationService: VerificationService;
  auditLog: AuditLog;
  /** Publie dans le salon d'alertes du serveur. */
  post: ChannelPoster;
  fetchIcon?: FetchIcon;
  clock?: () => Date;
}>;

/** L'anti-nuke côté Discord : il compte, arrête, photographie et restaure. */
export type AntiNukeGuard = Readonly<{
  /** Une entrée du journal d'audit de Discord. */
  onAuditEntry: (guild: Guild, entry: GuildAuditLogsEntry) => Promise<void>;
  /** Un membre retiré par le bot pour le compte d'un modérateur : il compte contre ce modérateur. */
  onDelegatedRemoval: (guild: Guild, moderatorId: string, targetId: string, kind: "member_ban" | "member_kick") => Promise<void>;
  /** Une restauration écrit sur ce serveur : ni journal du serveur ni automatisations pour ses effets. */
  restoring: (guildId: string) => boolean;
  /** Ce compte a-t-il été banni par une attaque arrêtée ? */
  isVictim: (guildId: string, userId: string) => Promise<boolean>;
  forget: (guildId: string, memberId: string) => Promise<void>;
  /** Demandes du panneau, restaurations à faire, incidents calmes, photos dues. */
  tick: () => Promise<void>;
  purge: () => Promise<number>;
}>;

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function createAntiNukeGuard({
  client,
  service,
  sanctionService,
  verificationService,
  auditLog,
  post,
  fetchIcon = (url) => fetchBytes(url, { timeoutMs: 10_000, maxBytes: 8 * 1024 * 1024 }),
  clock = () => new Date(),
}: Dependencies): AntiNukeGuard {
  const { store } = service;
  /** One chain per server: events are handled in the order Discord sent them. */
  const chains = new Map<string, Promise<void>>();
  const running = new Set<string>();
  const echoes = new Map<string, number>();
  let lastSnapshotPass = 0;

  const report = (what: string, guildId: string) => (error: unknown) => {
    logger.error(what, { guildId, error: errorText(error) });
  };

  const serial = (guildId: string, task: () => Promise<void>): Promise<void> => {
    const next = (chains.get(guildId) ?? Promise.resolve()).then(task).catch(report("Anti-nuke failed on an event", guildId));
    chains.set(guildId, next);
    void next.then(() => {
      if (chains.get(guildId) === next) {
        chains.delete(guildId);
      }
    });

    return next;
  };

  const audit = (
    action: AuditAction,
    guildId: string,
    targetId: string | null,
    metadata: Record<string, string | number | boolean | null>,
  ) =>
    auditLog
      .append({ id: crypto.randomUUID(), action, guildId, occurredAt: clock(), actorId: null, targetId, metadata })
      .catch(report("Failed to append audit event", guildId));

  /** Le salon d'alertes, et le propriétaire en message privé : le salon a pu être supprimé. */
  async function alert(guild: Guild, panel: Panel): Promise<void> {
    await post(guild.id, panel).catch(() => false);

    try {
      const owner = await client.users.fetch(guild.ownerId);
      await sendPanel(await owner.createDM(), panel);
    } catch (error) {
      logger.warn("Anti-nuke could not reach the server owner", { guildId: guild.id, error: errorText(error) });
    }
  }

  /** `false` when an attack started while the server was being read: that picture must not be kept. */
  async function takeSnapshot(guild: Guild): Promise<boolean> {
    const previous = await store.latestSnapshot(guild.id);
    const { data, holders, memberOverwrites, staff, hash } = await captureGuild(guild, previous, fetchIcon);
    const now = clock();

    if (await service.attacking(guild.id)) {
      return false;
    }

    if (previous && previous.hash === hash) {
      await store.touchSnapshot(previous.id, now);
    } else {
      await store.addSnapshot({
        id: crypto.randomUUID(),
        guildId: guild.id,
        createdAt: now,
        hash,
        channelCount: data.channels.filter((channel) => channel.type !== 4).length,
        roleCount: data.roles.filter((role) => role.id !== guild.id).length,
        data,
        holders,
        memberOverwrites,
      });
    }

    await store.replaceStaff(guild.id, staff);
    await store.pruneSnapshots(guild.id, SNAPSHOTS_KEPT);

    return true;
  }

  async function noteMissingPermissions(guild: Guild): Promise<void> {
    const me = guild.members.me;

    if (me) {
      await store.setMissingPermissions(
        guild.id,
        NEEDED.filter(([, bit]) => !me.permissions.has(bit)).map(([name]) => name),
      );
    }
  }

  /** Supprime sans attendre les webhooks et les bots posés par l'auteur : ils agissent à sa place. */
  async function cutReach(guild: Guild, items: readonly NukeItem[]): Promise<Readonly<{ webhooks: number; bots: number }>> {
    const reason = messages.antiNuke.reasons.stop;
    let webhooks = 0;
    let bots = 0;

    for (const item of items) {
      try {
        if (item.kind === "webhook_create") {
          await (await client.fetchWebhook(item.targetId)).delete(reason);
          webhooks += 1;
        } else if (item.kind === "bot_add" && item.targetId !== client.user?.id) {
          const bot = await guild.members.fetch(item.targetId).catch(() => null);

          if (bot?.kickable) {
            await bot.kick(reason);
            bots += 1;
          }
        }
      } catch (error) {
        logger.warn("Anti-nuke could not remove a webhook or a bot", { guildId: guild.id, error: errorText(error) });
      }
    }

    return { webhooks, bots };
  }

  async function openIncident(guild: Guild, trigger: Incident["trigger"], actions: readonly NukeAction[]): Promise<Incident | null> {
    const now = clock();
    const openedAt = actions.reduce((first, action) => (action.at < first ? action.at : first), now);
    // Taken before the first of these actions: a later picture already shows the damage.
    const snapshot = await store.latestSnapshot(guild.id, openedAt);
    await store.createIncident({
      id: crypto.randomUUID(),
      guildId: guild.id,
      trigger,
      openedAt,
      stoppedAt: now,
      lastEventAt: now,
      closedAt: null,
      resolvedAt: null,
      snapshotId: snapshot?.id ?? null,
    });

    return store.openIncident(guild.id);
  }

  async function planRestoreJob(guild: Guild, incident: Incident, settings: AntiNukeSettings): Promise<boolean> {
    if (await store.hasUnfinishedRestore(guild.id)) {
      return false;
    }

    const items = await store.items(incident.id);
    const needed = items.some((item) => item.kind !== "webhook_create" && item.kind !== "bot_add" && item.kind !== "member_kick");
    const anyPart = settings.parts.channels || settings.parts.roles || settings.parts.bans || settings.parts.server;

    if (!settings.autoRestore || !incident.snapshotId || !needed || !anyPart) {
      return false;
    }

    const now = clock();
    await store.addRestore({
      id: crypto.randomUUID(),
      guildId: guild.id,
      incidentId: incident.id,
      snapshotId: incident.snapshotId,
      requestedBy: null,
      full: false,
      parts: settings.parts,
      status: "pending",
      cursor: null,
      restoredChannels: 0,
      restoredRoles: 0,
      unbanned: 0,
      failed: 0,
      notBefore: new Date(now.getTime() + SETTLE_MS),
      createdAt: now,
    });

    return true;
  }

  async function stop(guild: Guild, actorId: string, trip: Extract<Observation, { kind: "trip" }>): Promise<void> {
    const settings = await service.settings(guild.id);
    const incident = trip.incident ?? (await openIncident(guild, trip.trigger, trip.actions));

    if (!incident) {
      return;
    }

    await store.addItems(incident.id, guild.id, trip.actions);
    // What they had queued for later must not go on without them.
    await sanctionService.cancelScheduledBy(guild.id, actorId).catch(report("Anti-nuke could not cancel scheduled sanctions", guild.id));
    const stopped = await stopActor(guild, actorId, settings.response, messages.antiNuke.reasons.stop);
    const known = incident.actors.some((actor) => actor.actorId === actorId);
    const now = clock();

    if (!known) {
      await store.addActor(incident.id, guild.id, { actorId, name: stopped.name, bot: stopped.bot, outcome: stopped.outcome });
    }

    await store.updateIncident(incident.id, { stoppedAt: now, lastEventAt: now });
    const items = await store.items(incident.id);
    const removed = await cutReach(guild, trip.actions);

    for (const item of items.filter((entry) => entry.kind === "member_ban" && entry.memberId)) {
      await verificationService
        .retract(guild.id, item.memberId!, "ban", new Date(incident.openedAt.getTime() - SETTLE_MS))
        .catch(report("Anti-nuke could not retract a ban fact", guild.id));
    }

    if (known) {
      // The actor could not be stopped and went on after the last restore.
      await planRestoreJob(guild, incident, settings);
      return;
    }

    await store.appendLog(incident.id, { at: now, code: "limit", data: { trigger: trip.trigger } });
    await store.appendLog(incident.id, { at: clock(), code: "response", data: { outcome: stopped.outcome, ...removed } });
    await verificationService.report(guild.id, actorId, "nuke").catch(report("Could not record a nuke fact", guild.id));
    await audit("antinuke.stopped", guild.id, actorId, { trigger: trip.trigger, outcome: stopped.outcome, incident: incident.id });

    const restoring = await planRestoreJob(guild, incident, settings);
    const damaged = items.some((item) => DAMAGING.has(item.kind) || item.kind === "channel_create" || item.kind === "role_create");
    await alert(
      guild,
      alertPanel({
        actor: `<@${actorId}>`,
        server: guild.name,
        trigger: trip.trigger,
        outcome: stopped.outcome,
        restore: restoring ? "auto" : damaged ? "manual" : "none",
      }),
    );
    await store.appendLog(incident.id, { at: clock(), code: "alerted" });

    if (!damaged) {
      await store.appendLog(incident.id, { at: clock(), code: "nothing_to_restore" });
    }
  }

  async function handle(guild: Guild, actorId: string, actions: readonly NukeAction[]): Promise<void> {
    const botId = client.user?.id ?? "";

    for (const action of actions) {
      const observation = await service.observe({ guildId: guild.id, actorId, ownerId: guild.ownerId, botId, action });

      if (observation.kind === "trip") {
        await stop(guild, actorId, observation);
      } else if (observation.kind === "ongoing") {
        await cutReach(guild, [action]);

        // A late audit entry may arrive once the restore of this incident is already over.
        if (DAMAGING.has(action.kind)) {
          await planRestoreJob(guild, observation.incident, await service.settings(guild.id));
        }
      }
    }
  }

  async function runCommands(): Promise<void> {
    for (const command of await store.pendingCommands(10)) {
      const guild = client.guilds.cache.get(command.guildId);
      const fail = (code: string) => store.finishCommand(command.id, "failed", clock(), code);

      try {
        if (!guild) {
          await fail("gone");
        } else if (command.requestedBy !== guild.ownerId) {
          await fail("not_owner");
        } else if (command.action === "snapshot") {
          if ((await store.openIncident(guild.id)) || running.has(guild.id)) {
            await fail("attack");
            continue;
          }

          if (!(await takeSnapshot(guild))) {
            await fail("attack");
            continue;
          }

          // The owner accepts the server as it is now.
          await store.resolveIncidents(guild.id, clock());
          await store.finishCommand(command.id, "done", clock());
        } else {
          const snapshot = await store.latestSnapshot(guild.id);

          if (!snapshot) {
            await fail("no_snapshot");
            continue;
          }

          if (!(await store.hasUnfinishedRestore(guild.id))) {
            const settings = await service.settings(guild.id);
            const now = clock();
            await store.addRestore({
              id: crypto.randomUUID(),
              guildId: guild.id,
              incidentId: (await store.unresolvedIncident(guild.id))?.id ?? null,
              snapshotId: snapshot.id,
              requestedBy: command.requestedBy,
              full: true,
              parts: settings.parts,
              status: "pending",
              cursor: null,
              restoredChannels: 0,
              restoredRoles: 0,
              unbanned: 0,
              failed: 0,
              notBefore: now,
              createdAt: now,
            });
          }

          await store.finishCommand(command.id, "done", clock());
        }
      } catch (error) {
        report("Anti-nuke panel request crashed", command.guildId)(error);
        await fail("failed").catch(() => undefined);
      }
    }
  }

  async function restore(guild: Guild, job: RestoreJob): Promise<void> {
    try {
      if (job.incidentId) {
        await store.appendLog(job.incidentId, { at: clock(), code: "restore_started" });
      }

      const itemsNow = async () =>
        (!job.full && job.incidentId ? await store.items(job.incidentId) : await store.unresolvedItems(guild.id)).length;
      const planned = await itemsNow();
      const result = await runRestore(guild, job, { store, sanctionService, clock });

      if (job.incidentId) {
        await store.appendLog(job.incidentId, { at: clock(), code: "restored", data: { ...result } });
      }

      if ((await itemsNow()) > planned) {
        // Damage done while this restore was running: it gets its own pass, and the snapshots stay frozen.
        const now = clock();
        await store.addRestore({
          ...job,
          id: crypto.randomUUID(),
          status: "pending",
          cursor: null,
          restoredChannels: 0,
          restoredRoles: 0,
          unbanned: 0,
          failed: 0,
          notBefore: new Date(now.getTime() + SETTLE_MS),
          createdAt: now,
        });
      } else if (result.failed === 0) {
        // An automatic restore only repaired its own incident: an older unrepaired one stays so.
        if (!job.full && job.incidentId) {
          await store.updateIncident(job.incidentId, { resolvedAt: clock() });
        } else {
          await store.resolveIncidents(guild.id, clock());
        }
      }

      await audit("antinuke.restored", guild.id, null, { ...result, full: job.full });
      await alert(guild, restoredPanel(result));
    } catch (error) {
      report("Anti-nuke restore crashed", guild.id)(error);
      await store.updateRestore(job.id, { status: "failed", finishedAt: clock() }).catch(() => undefined);
    }
  }

  /** Lance les restaurations dues sans les attendre : elles durent, et le reste du passage ne doit pas. */
  async function startRestores(): Promise<void> {
    for (const job of await store.dueRestores(clock(), 20)) {
      if (running.size >= MAX_PARALLEL_RESTORES) {
        return;
      }

      if (running.has(job.guildId)) {
        continue;
      }

      const guild = client.guilds.cache.get(job.guildId);

      if (!guild) {
        await store.updateRestore(job.id, { status: "failed", finishedAt: clock() });
        continue;
      }

      running.add(job.guildId);
      void restore(guild, job).finally(() => {
        running.delete(job.guildId);
        echoes.set(job.guildId, clock().getTime() + RESTORE_ECHO_MS);
      });
    }
  }

  async function closeQuiet(): Promise<void> {
    for (const incident of await store.quietIncidents(new Date(clock().getTime() - QUIET_MS), 20)) {
      if (await store.hasUnfinishedRestore(incident.guildId)) {
        continue;
      }

      const items = await store.items(incident.id);
      const damaged = items.some((item) => DAMAGING.has(item.kind));
      const now = clock();
      await store.updateIncident(incident.id, { closedAt: now, ...(damaged ? {} : { resolvedAt: now }) });
    }
  }

  async function snapshotDue(): Promise<void> {
    const now = clock();

    if (now.getTime() - lastSnapshotPass < SNAPSHOT_PASS_MS) {
      return;
    }

    lastSnapshotPass = now.getTime();

    for (const guildId of await store.dueGuilds(new Date(now.getTime() - SNAPSHOT_EVERY_MS), SNAPSHOT_BATCH, now)) {
      const guild = client.guilds.cache.get(guildId);

      if (!guild) {
        continue;
      }

      try {
        await noteMissingPermissions(guild);

        if (!running.has(guildId) && !(await store.hasUnfinishedRestore(guildId)) && !(await service.frozen(guildId))) {
          await takeSnapshot(guild);
        }
      } catch (error) {
        report("Anti-nuke snapshot failed", guildId)(error);
      }
    }
  }

  return {
    async onAuditEntry(guild, entry) {
      const actorId = entry.executorId;

      // The bot's own actions are counted through `onDelegatedRemoval`, against whoever asked for them.
      if (!actorId || actorId === client.user?.id || actorId === guild.ownerId) {
        return;
      }

      if (!(await service.settings(guild.id)).enabled) {
        return;
      }

      await serial(guild.id, async () => handle(guild, actorId, await actionsOf(guild, entry)));
    },

    async onDelegatedRemoval(guild, moderatorId, targetId, kind) {
      if (!(await service.settings(guild.id)).enabled) {
        return;
      }

      const action: NukeAction = { kind, targetId, memberId: targetId, name: null, trigger: "members", weight: 1, at: clock() };
      await serial(guild.id, () => handle(guild, moderatorId, [action]));
    },

    restoring: (guildId) => running.has(guildId) || (echoes.get(guildId) ?? 0) > clock().getTime(),

    isVictim: (guildId, userId) => store.isVictim(guildId, userId, new Date(clock().getTime() - VICTIM_MS)),

    forget: (guildId, memberId) => service.forget(guildId, memberId),

    async tick() {
      await runCommands();
      await startRestores();
      await closeQuiet();
      await snapshotDue();

      for (const [guildId, until] of echoes) {
        if (until <= clock().getTime()) {
          echoes.delete(guildId);
        }
      }
    },

    purge: () => service.purge(),
  };
}
