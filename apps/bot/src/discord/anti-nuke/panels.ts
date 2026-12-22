import { messages } from "@/discord/messages.ts";
import { createPanel, type Panel, type PanelField } from "@/discord/ui/panels.ts";
import type { StopOutcome, Trigger } from "@/domain/anti-nuke/anti-nuke-types.ts";
import type { RestoreResult } from "./restore.ts";

const text = messages.antiNuke;

export function alertPanel(
  facts: Readonly<{ actor: string; server: string; trigger: Trigger; outcome: StopOutcome; restore: "auto" | "manual" | "none" }>,
): Panel {
  const fields: PanelField[] = [
    { name: text.fields.limit, value: text.triggers[facts.trigger] },
    { name: text.fields.response, value: text.outcomes[facts.outcome] },
  ];

  if (facts.restore !== "none") {
    fields.push({ name: text.fields.restore, value: facts.restore === "auto" ? text.restoring : text.manualRestore });
  }

  const description = text.alert.text(facts.actor, facts.server);

  return createPanel({
    category: "admin",
    tone: "danger",
    title: text.alert.title,
    description: facts.outcome === "failed" ? `${description}\n${text.alert.failed}` : description,
    fields,
    footer: text.posted,
    timestamp: true,
  });
}

export function restoredPanel(result: RestoreResult): Panel {
  const done = text.restored.text(result.channels, result.roles, result.unbanned);

  return createPanel({
    category: "admin",
    tone: result.failed > 0 ? "warning" : "success",
    title: text.restored.title,
    description: result.failed > 0 ? `${done}\n${text.restored.failures(result.failed)}` : done,
    footer: text.posted,
    timestamp: true,
  });
}
