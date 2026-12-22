/** The sentences of the incident list, built from the codes and counts the bot records. */
import type { Incident, IncidentState, LogEntry } from "@/lib/panel-db/anti-nuke/anti-nuke-schema";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

export function incidentTitle({ actor, actors, trigger, counts }: Incident): string {
  const who = actor?.name ?? (actor?.bot ? "Unknown bot" : "Unknown account");
  const of = (kind: string) => counts[kind] ?? 0;
  const joined = (parts: ReadonlyArray<[number, string]>) =>
    parts
      .filter(([count]) => count > 0)
      .map(([count, word]) => plural(count, word))
      .join(" and ");

  let did: string;
  switch (trigger) {
    case "channels_deleted":
    case "roles_deleted":
      did = `deleted ${
        joined([
          [of("channel_delete"), "channel"],
          [of("role_delete"), "role"],
        ]) || "channels"
      }`;
      break;
    case "channels_created":
      did = `created ${joined([[of("channel_create"), "channel"]]) || "channels in a burst"}`;
      break;
    case "members":
      did =
        of("member_prune") > 0 ? "pruned members" : `removed ${joined([[of("member_ban") + of("member_kick"), "member"]]) || "members"}`;
      break;
    case "webhooks":
      did = `created ${joined([[of("webhook_create"), "webhook"]]) || "webhooks"}`;
      break;
    case "bots":
      did = `added ${joined([[of("bot_add"), "bot"]]) || "bots"}`;
      break;
    default:
      did = "handed out dangerous permissions";
  }

  return `${who}${actors > 1 ? ` and ${plural(actors - 1, "other")}` : ""} ${did}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const two = (value: number) => String(value).padStart(2, "0");

export function incidentSub({ openedAt, stoppedAt, state, counts }: Incident): string {
  const opened = new Date(openedAt);
  const date = `${MONTHS[opened.getUTCMonth()]} ${opened.getUTCDate()}, ${two(opened.getUTCHours())}:${two(opened.getUTCMinutes())} UTC`;

  if (state === "not_stopped") return `${date} · could not be stopped`;

  const destroyed = ["channel_delete", "role_delete", "member_ban", "member_kick", "member_prune"].some((kind) => (counts[kind] ?? 0) > 0);
  if (!destroyed) return `${date} · stopped before any deletion`;

  const seconds = Math.max(0, Math.round((Date.parse(stoppedAt) - Date.parse(openedAt)) / 1000));
  return `${date} · stopped after ${seconds < 60 ? `${seconds} s` : `${Math.round(seconds / 60)} min`}`;
}

export const STATE_LABELS: Record<IncidentState, Readonly<{ text: string; tone: string }>> = {
  restoring: { text: "Restoring", tone: "warn" },
  restored: { text: "Restored", tone: "ac" },
  partly_restored: { text: "Partly restored", tone: "warn" },
  not_stopped: { text: "Not stopped", tone: "bad" },
  stopped: { text: "Stopped", tone: "" },
};

const LIMIT_PASSED: Record<string, string> = {
  channels_deleted: "Channel deletions passed the limit",
  channels_created: "Channel creations passed the limit",
  roles_deleted: "Role deletions passed the limit",
  roles_granted: "Dangerous permissions passed the limit",
  members: "Member removals passed the limit",
  webhooks: "Webhook limit passed",
  bots: "Bot limit passed",
};

const OUTCOMES: Record<string, string> = {
  roles_removed: "Roles removed",
  banned: "Actor banned",
  neutralised: "Bot role permissions cleared",
  kicked: "Bot kicked",
  gone: "Actor had already left",
  failed: "Could not be stopped: its role is above the bot",
};

const number = (value: unknown) => (typeof value === "number" ? value : 0);

export const logTime = (at: string) => new Date(at).toISOString().slice(11, 19);

export function logText({ code, data }: LogEntry, incident: Incident): string {
  switch (code) {
    case "limit":
      return LIMIT_PASSED[String(data.trigger)] ?? "A limit was passed";
    case "response": {
      const removed = [
        number(data.webhooks) > 0 ? `${plural(number(data.webhooks), "webhook")} deleted` : "",
        number(data.bots) > 0 ? `${plural(number(data.bots), "bot")} kicked` : "",
      ].filter(Boolean);
      return [OUTCOMES[String(data.outcome)] ?? "Actor handled", ...removed].join(", ");
    }
    case "restore_started":
      return "Restore started";
    case "restored": {
      const parts = [`${plural(number(data.channels), "channel")} and ${plural(number(data.roles), "role")} rebuilt`];
      if (number(data.unbanned) > 0) parts.push(`${plural(number(data.unbanned), "member")} unbanned`);
      if (number(data.failed) > 0) parts.push(`${plural(number(data.failed), "item")} failed`);
      return parts.join(", ");
    }
    case "alerted":
      return (incident.counts.channel_delete ?? 0) > 0 ? "Owner alerted. Messages in deleted channels are lost" : "Owner alerted";
    case "nothing_to_restore":
      return "Nothing to restore";
    default:
      return code;
  }
}
