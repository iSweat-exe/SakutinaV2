"use client";

import { useState } from "react";
import { GitBranch, Pencil, Plus, Trash } from "runeicons-react";
import { removeAutomation, switchAutomation } from "@/app/servers/[guildId]/automation/actions";
import { FlowEditor } from "@/components/automation/flow-editor";
import { Section } from "@/components/kit/section";
import { Status } from "@/components/kit/status";
import { useSave } from "@/components/tools/use-save";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  describeDelay,
  describeTrigger,
  newAutomation,
  stepsOf,
  triggerDraftOf,
  type AutomationDraft,
  type StepDraft,
} from "@/lib/automation/graph";
import type { AutomationItem, Automations } from "@/lib/panel-db/automations/automations-schema";

const when = (iso: string) => `${new Date(iso).toLocaleString("en-GB", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" })} UTC`;

const draftOf = (item: AutomationItem): AutomationDraft => ({
  id: item.id,
  name: item.name,
  enabled: item.enabled,
  trigger: triggerDraftOf(item.graph.trigger),
  steps: stepsOf(item.graph),
});

/** One line per block of a flow, indented under its condition: what the automation does, at a glance. */
function outline(
  steps: readonly StepDraft[],
  names: Readonly<{ channels: Map<string, string>; roles: Map<string, string> }>,
  depth = 0,
): string[] {
  return steps.flatMap((step): string[] => {
    const pad = "  ".repeat(depth);

    switch (step.type) {
      case "send_message":
        return [
          `${pad}Send a message ${step.channelId === "event" ? "in the channel of the message" : `in #${names.channels.get(step.channelId ?? "") ?? "unknown"}`}`,
        ];
      case "add_role":
        return [`${pad}Give ${names.roles.get(step.roleId ?? "") ?? "a role"}`];
      case "remove_role":
        return [`${pad}Remove ${names.roles.get(step.roleId ?? "") ?? "a role"}`];
      case "log":
        return [`${pad}Write to the log`];
      case "delay":
        return [`${pad}Wait ${describeDelay(step.seconds)}`];
      case "condition":
        return [
          `${pad}If a condition holds`,
          ...outline(step.then, names, depth + 1),
          `${pad}Otherwise`,
          ...outline(step.otherwise, names, depth + 1),
        ];
    }
  });
}

/**
 * The server's automations: a trigger, then blocks (conditions, actions, delays) that the bot runs. Nothing here touches money or
 * punishes anyone; messages are compared and forgotten, never stored.
 */
export function AutomationView({ guildId, data }: Readonly<{ guildId: string; data: Automations }>) {
  const [editing, setEditing] = useState<AutomationDraft | null>(null);
  const { busy, notice, setNotice, run } = useSave();

  if (editing) {
    return <FlowEditor guildId={guildId} data={data} initial={editing} onClose={() => setEditing(null)} />;
  }

  const names = {
    channels: new Map(data.channels.map((channel) => [channel.id, channel.name])),
    roles: new Map(data.roles.map((role) => [role.id, role.name])),
  };
  const full = data.items.length >= data.limits.maxAutomations;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {data.items.length} of {data.limits.maxAutomations} automations
          {data.pendingRuns > 0 ? ` · ${data.pendingRuns} waiting on a delay` : ""}.
        </p>
        <Button disabled={full} onClick={() => (setNotice(null), setEditing(newAutomation(crypto.randomUUID())))}>
          <Plus /> New automation
        </Button>
      </div>
      {notice ? (
        <p role="status" className={`text-sm ${notice.tone === "error" ? "text-danger" : "text-muted-foreground"}`}>
          {notice.text}
        </p>
      ) : null}
      {data.items.map((item) => (
        <Section
          key={item.id}
          icon={GitBranch}
          tint={item.enabled ? "violet" : "neutral"}
          title={item.name}
          hint={describeTrigger(item.graph.trigger)}
          action={
            <div className="flex items-center gap-2">
              <Status dot tint={item.enabled ? "green" : "neutral"}>
                {item.enabled ? "Active" : "Off"}
              </Status>
              <Switch
                aria-label={`${item.enabled ? "Turn off" : "Turn on"} ${item.name}`}
                checked={item.enabled}
                disabled={busy}
                onCheckedChange={(enabled) =>
                  run(() => switchAutomation(guildId, item.id, enabled), enabled ? "Turned on." : "Turned off.")
                }
              />
            </div>
          }
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <pre className="font-sans text-sm whitespace-pre-wrap text-muted-foreground">
                {outline(stepsOf(item.graph), names).join("\n")}
              </pre>
              <p className="text-xs text-muted-foreground">
                {item.runCount === 0 ? "Never ran" : `Ran ${item.runCount} time${item.runCount === 1 ? "" : "s"}`}
                {item.lastRunAt ? ` · last ${when(item.lastRunAt)}` : ""}
              </p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => (setNotice(null), setEditing(draftOf(item)))}>
                <Pencil /> Edit
              </Button>
              <Button variant="outline" size="sm" disabled={busy} onClick={() => run(() => removeAutomation(guildId, item.id), "Removed.")}>
                <Trash /> Delete
              </Button>
            </div>
          </div>
        </Section>
      ))}
      {data.items.length === 0 ? (
        <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
          No automation yet. Start with a trigger, such as a member joining, then add what the bot should do: send a message, give a role,
          wait, or branch on a condition.
        </p>
      ) : null}
      {data.recentLogs.length > 0 ? (
        <Section title="Log" hint="The last lines written by “Write to the log” blocks">
          <ul className="flex flex-col gap-1 text-sm">
            {data.recentLogs.map((line) => (
              <li key={`${line.at}-${line.text}`} className="flex flex-wrap gap-x-3">
                <span className="text-xs text-muted-foreground tabular-nums">{when(line.at)}</span>
                <span className="font-medium">{line.automation}</span>
                <span className="text-muted-foreground">{line.text}</span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}
