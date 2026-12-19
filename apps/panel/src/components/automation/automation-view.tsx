"use client";

import { useState } from "react";
import { GitBranch, Pencil, Plus, Trash } from "runeicons-react";
import { removeAutomation, switchAutomation } from "@/app/servers/[guildId]/automation/actions";
import { FlowCanvas } from "@/components/automation/flow-canvas";
import { Section } from "@/components/kit/section";
import { Status } from "@/components/kit/status";
import { useSave } from "@/components/tools/use-save";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { describeTrigger, flowOf, newAutomation, outlineOf, type AutomationDraft, type Names } from "@/lib/automation/graph";
import type { AutomationItem, Automations } from "@/lib/panel-db/automations/automations-schema";
import { SwapLabel } from "@/components/kit/swap-label";

const when = (iso: string) => `${new Date(iso).toLocaleString("en-GB", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" })} UTC`;

const draftOf = (item: AutomationItem): AutomationDraft => ({ id: item.id, name: item.name, enabled: item.enabled, ...flowOf(item.graph) });

/** How many lines of a flow the list shows before “and N more”: the canvas has the rest. */
const PREVIEW = 5;

/** A flow in a few lines: how many blocks, then the first ones in reading order. */
function Outline({ item, names }: Readonly<{ item: AutomationItem; names: Names }>) {
  const lines = outlineOf(item.graph, names);

  if (lines.length === 0) {
    return <p className="text-sm text-muted-foreground">Nothing after the trigger yet.</p>;
  }

  return (
    <div className="flex flex-col gap-1">
      <p className="text-xs font-medium">
        {item.graph.nodes.length} {item.graph.nodes.length === 1 ? "block" : "blocks"}
      </p>
      <ol className="flex list-decimal flex-col gap-0.5 pl-4 text-sm text-muted-foreground">
        {lines.slice(0, PREVIEW).map((line, index) => (
          <li key={`${index}-${line}`}>{line}</li>
        ))}
      </ol>
      {lines.length > PREVIEW ? <p className="text-xs text-muted-foreground">and {lines.length - PREVIEW} more</p> : null}
    </div>
  );
}

/**
 * The server's automations: a trigger, then blocks (conditions, actions, delays) linked on a canvas, that the bot runs. Nothing here touches money or
 * punishes anyone; messages are compared and forgotten, never stored.
 */
export function AutomationView({ guildId, data }: Readonly<{ guildId: string; data: Automations }>) {
  const [editing, setEditing] = useState<AutomationDraft | null>(null);
  const { busy, notice, setNotice, run } = useSave();

  if (editing) {
    return <FlowCanvas guildId={guildId} data={data} initial={editing} onClose={() => setEditing(null)} />;
  }

  const names: Names = {
    channels: new Map(data.channels.map((channel) => [channel.id, channel.name])),
    roles: new Map(data.roles.map((role) => [role.id, role.name])),
  };
  const full = data.items.length >= data.limits.maxAutomations;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 text-sm text-muted-foreground">
          {data.items.length} of {data.limits.maxAutomations} automations
          {data.pendingRuns > 0 ? ` · ${data.pendingRuns} waiting on a delay` : ""}.
        </p>
        <Button disabled={full} onClick={() => (setNotice(null), setEditing(newAutomation()))}>
          <Plus /> New automation
        </Button>
      </div>
      <p role="status" className={`min-h-5 text-sm ${notice?.tone === "error" ? "text-danger" : "text-muted-foreground"}`}>
        {notice?.text}
      </p>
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
                <SwapLabel active={!item.enabled} idle="Active" busy="Off" />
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
          <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Outline item={item} names={names} />
              <p className="text-xs text-muted-foreground">
                {item.runCount === 0 ? "Never ran" : `Ran ${item.runCount} time${item.runCount === 1 ? "" : "s"}`}
                {item.lastRunAt ? ` · last ${when(item.lastRunAt)}` : ""}
              </p>
            </div>
            <div className="flex gap-2 *:flex-1 sm:*:flex-none">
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
