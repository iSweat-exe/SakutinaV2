"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { removeAutomation, switchAutomation } from "@/app/servers/[guildId]/automation/actions";
import { BLOCK_LABELS, TRIGGER_LABELS, type BlockType, type Graph } from "@/lib/automation/graph";
import type { AutomationItem, Automations } from "@/lib/panel-db/automations/automations-schema";
import type { IconName } from "@/v2/icon";
import { Icon } from "@/v2/icon";
import { ConfirmDialog } from "@/v2/modal";
import { Button, EmptyState, KpiStrip, PageHeader, Section, Switch } from "@/v2/primitives";
import { useToast } from "@/v2/toast";
import { BLOCK_VIEW, TRIGGER_ICON } from "./meta";
import { TEMPLATES } from "./templates";

const n = (value: number) => value.toLocaleString("en-GB");
/** How many steps a row names before “+N”: the editor has the rest. */
const SHOWN = 4;

/** The kinds of the steps of a stored flow, in reading order (a block reached twice is listed once). */
function chainOf(graph: Graph): BlockType[] {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const seen = new Set<string>();
  const chain: BlockType[] = [];

  const walk = (id: string | null) => {
    const node = id === null ? undefined : byId.get(id);

    if (!node || seen.has(node.id)) return;

    seen.add(node.id);
    chain.push(node.type === "action" ? node.action : node.type);

    if (node.type === "condition") {
      walk(node.then);
      walk(node.else);
    } else {
      walk(node.next);
    }
  };

  walk(graph.start);

  return chain;
}

/** The server's automations: a trigger, then what the bot does. Nothing here touches money or punishes anyone. */
export function AutomationList({ guildId, serverName, data }: Readonly<{ guildId: string; serverName: string; data: Automations }>) {
  const router = useRouter();
  const toast = useToast();
  const [items, setItems] = useState<readonly AutomationItem[]>(data.items);
  const [removing, setRemoving] = useState<AutomationItem | null>(null);
  const [busy, setBusy] = useState(false);
  const base = `/servers/${guildId}/automation`;
  const full = items.length >= data.limits.maxAutomations;
  const active = items.filter((item) => item.enabled).length;
  const runs = items.reduce((total, item) => total + item.runCount, 0);

  const toggle = async (item: AutomationItem, enabled: boolean) => {
    setItems((current) => current.map((entry) => (entry.id === item.id ? { ...entry, enabled } : entry)));
    const result = await switchAutomation(guildId, item.id, enabled);

    if (result.ok) {
      toast.ok(`${item.name} ${enabled ? "turned on" : "turned off"}`, {
        key: `automation-${item.id}`,
        undo: () => void toggle(item, !enabled),
      });
    } else {
      setItems((current) => current.map((entry) => (entry.id === item.id ? { ...entry, enabled: item.enabled } : entry)));
      toast.bad(result.message, { key: `automation-${item.id}` });
    }
  };

  const remove = async () => {
    if (!removing) return;

    setBusy(true);
    const result = await removeAutomation(guildId, removing.id);
    setBusy(false);

    if (result.ok) {
      setItems((current) => current.filter((entry) => entry.id !== removing.id));
      toast.ok(`${removing.name} deleted`, { key: "automation-delete" });
      setRemoving(null);
      router.refresh();
    } else {
      toast.bad(result.message, { key: "automation-delete" });
    }
  };

  const templates = (
    <div className="tpls">
      {TEMPLATES.map((template) => (
        <a key={template.id} className="tpl" href={`${base}/new?template=${template.id}`}>
          <b>{template.name}</b>
          <small>{template.desc}</small>
        </a>
      ))}
    </div>
  );

  return (
    <div className="pg-auto">
      <PageHeader title="Automation" description={`${serverName} · ${n(items.length)} of ${n(data.limits.maxAutomations)} automations`}>
        <Button href={`${base}/new`} disabled={full}>
          <Icon name="plus" />
          New automation
        </Button>
      </PageHeader>

      {items.length > 0 ? (
        <>
          <KpiStrip
            items={[
              { label: "Automations", value: n(items.length), context: `of ${n(data.limits.maxAutomations)} available` },
              { label: "Active", value: n(active), context: "running now" },
              { label: "Runs", value: n(runs), context: "across all automations" },
              {
                label: "Waiting",
                value: n(data.pendingRuns),
                context: data.pendingRuns === 0 ? "no run is paused on a delay" : "paused on a delay",
              },
            ]}
          />
          <Section title="Your automations" caption="A trigger, then what the bot does. Open one to edit it.">
            <div className="feed">
              {items.map((item) => {
                const chain = chainOf(item.graph);
                const label = [TRIGGER_LABELS[item.triggerKind].name, ...chain.map((type) => BLOCK_LABELS[type])].join(", then ");

                return (
                  <div key={item.id} className={`au${item.enabled ? "" : " off"}`}>
                    <a className="main" href={`${base}/${item.id}`}>
                      <b>{item.name}</b>
                      <span className="chain" role="img" aria-label={label}>
                        <Chip tone="t" icon={TRIGGER_ICON[item.triggerKind]} label={TRIGGER_LABELS[item.triggerKind].name} />
                        {chain.slice(0, SHOWN).map((type, index) => (
                          <span key={`${index}-${type}`} style={{ display: "contents" }}>
                            <Icon name="right" className="ar" />
                            <Chip icon={BLOCK_VIEW[type].icon} label={BLOCK_LABELS[type]} />
                          </span>
                        ))}
                        {chain.length > SHOWN ? <span className="cg">+{chain.length - SHOWN}</span> : null}
                      </span>
                    </a>
                    <span className="meta">
                      <b>{n(item.runCount)}</b>
                      <span>{item.runCount === 1 ? "run" : "runs"}</span>
                    </span>
                    <button type="button" className="cfg" aria-label={`Delete ${item.name}`} onClick={() => setRemoving(item)}>
                      Delete
                    </button>
                    <Switch checked={item.enabled} label={item.name} onChange={(enabled) => void toggle(item, enabled)} />
                  </div>
                );
              })}
            </div>
          </Section>
          <Section title="Start from a template" caption="A ready flow you can adjust.">
            {templates}
          </Section>
        </>
      ) : (
        <>
          <EmptyState
            icon="flow"
            title="No automation yet"
            hint="Start with a trigger, such as a member joining, then add what the bot should do."
            action={
              <Button href={`${base}/new`}>
                <Icon name="plus" />
                New automation
              </Button>
            }
          />
          <Section title="Or start from a template">{templates}</Section>
        </>
      )}

      {data.recentLogs.length > 0 ? (
        <Section title="Log" caption="The last lines written by “Write to log” steps.">
          <div className="feed">
            {data.recentLogs.map((line) => (
              <div className="row" key={`${line.at}-${line.text}`}>
                <span className="grow">
                  <b>{line.automation}</b>
                  <small>{line.text}</small>
                </span>
                <span className="when">{new Date(line.at).toISOString().slice(0, 16).replace("T", " ")} UTC</span>
              </div>
            ))}
          </div>
        </Section>
      ) : null}

      <ConfirmDialog
        open={removing !== null}
        title="Delete this automation?"
        description={removing ? `“${removing.name}” stops running and the runs waiting on a delay are dropped.` : undefined}
        confirmLabel="Delete"
        danger
        busy={busy}
        onClose={() => setRemoving(null)}
        onConfirm={() => void remove()}
      />
    </div>
  );
}

function Chip({ icon, label, tone }: Readonly<{ icon: IconName; label: string; tone?: "t" }>) {
  return (
    <span className={`cg${tone ? ` ${tone}` : ""}`}>
      <Icon name={icon} />
      {label}
    </span>
  );
}
