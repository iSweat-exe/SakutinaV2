"use client";

import { useState } from "react";
import { GitBranch, Zap } from "runeicons-react";
import { saveAutomation } from "@/app/servers/[guildId]/automation/actions";
import { Block, Connector, StepList } from "@/components/automation/blocks";
import { ChannelPicker, RolePicker } from "@/components/automation/pickers";
import { Section } from "@/components/kit/section";
import { useSave } from "@/components/tools/use-save";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  LIMITS,
  TRIGGER_KINDS,
  TRIGGER_LABELS,
  countSteps,
  graphOf,
  problemsOf,
  retarget,
  type AutomationDraft,
  type KeywordMatch,
  type TriggerDraft,
  type TriggerKind,
} from "@/lib/automation/graph";
import type { Automations } from "@/lib/panel-db/automations/automations-schema";

const MATCHES: Readonly<Record<KeywordMatch, string>> = {
  contains: "contains a keyword",
  starts: "starts with a keyword",
  exact: "is exactly a keyword",
};

/** The blocks of one automation, top to bottom: the trigger, then what to do. Saving sends the whole graph; the database validates it. */
export function FlowEditor({
  guildId,
  data,
  initial,
  onClose,
}: Readonly<{ guildId: string; data: Automations; initial: AutomationDraft; onClose: () => void }>) {
  const [draft, setDraft] = useState(initial);
  const { busy, notice, setNotice, run } = useSave();
  const problems = problemsOf(draft);
  const blocks = countSteps(draft.steps);
  const patchTrigger = (change: Partial<TriggerDraft>) => setDraft((value) => ({ ...value, trigger: { ...value.trigger, ...change } }));
  const { trigger } = draft;

  return (
    <div className="flex flex-col gap-4">
      <Section
        icon={GitBranch}
        tint="violet"
        title={draft.id ? "Edit automation" : "New automation"}
        hint={`${blocks} of ${Math.min(data.limits.maxNodes, LIMITS.nodes)} blocks`}
        action={
          <div className="flex items-center gap-2">
            <Label htmlFor="automation-enabled" className="text-xs text-muted-foreground">
              Active
            </Label>
            <Switch
              id="automation-enabled"
              checked={draft.enabled}
              onCheckedChange={(enabled) => setDraft((value) => ({ ...value, enabled }))}
            />
          </div>
        }
      >
        <div className="flex max-w-xl flex-col gap-1.5">
          <Label htmlFor="automation-name">Name</Label>
          <Input
            id="automation-name"
            maxLength={60}
            value={draft.name}
            placeholder="Welcome new members"
            onChange={(event) => setDraft((value) => ({ ...value, name: event.target.value }))}
          />
        </div>
      </Section>

      <div className="mx-auto flex w-full max-w-3xl flex-col">
        <Block icon={Zap} tint="amber" title="When">
          <Select
            value={trigger.kind}
            onValueChange={(kind) =>
              setDraft((value) => retarget(value, TRIGGER_KINDS.find((entry) => entry === kind) ?? value.trigger.kind))
            }
          >
            <SelectTrigger aria-label="Trigger" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TRIGGER_KINDS.map((kind) => (
                <SelectItem key={kind} value={kind}>
                  {TRIGGER_LABELS[kind].name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">{TRIGGER_LABELS[trigger.kind].hint}</p>
          <TriggerFields kind={trigger.kind} trigger={trigger} data={data} onChange={patchTrigger} />
        </Block>
        <Connector />
        <StepList
          steps={draft.steps}
          around={{ trigger: trigger.kind, channels: data.channels, roles: data.roles, blocks }}
          onChange={(steps) => setDraft((value) => ({ ...value, steps }))}
        />
      </div>

      <div className="sticky bottom-4 z-10 flex flex-col gap-2 rounded-lg border bg-card px-4 py-3">
        {problems.length > 0 ? (
          <ul className="list-disc pl-4 text-xs text-muted-foreground">
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        ) : null}
        <div className="flex items-center justify-between gap-3">
          <p role="status" className={`text-sm ${notice?.tone === "error" ? "text-danger" : "text-muted-foreground"}`}>
            {notice?.text ?? ""}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" disabled={busy} onClick={() => (setNotice(null), onClose())}>
              Cancel
            </Button>
            <Button
              disabled={busy || problems.length > 0}
              onClick={() =>
                run(
                  () => saveAutomation(guildId, { id: draft.id, name: draft.name.trim(), enabled: draft.enabled, graph: graphOf(draft) }),
                  "Saved.",
                  onClose,
                )
              }
            >
              {busy ? "Saving…" : "Save automation"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function TriggerFields({
  kind,
  trigger,
  data,
  onChange,
}: Readonly<{ kind: TriggerKind; trigger: TriggerDraft; data: Automations; onChange: (change: Partial<TriggerDraft>) => void }>) {
  if (kind === "message_keyword") {
    return (
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="trigger-keywords" className="text-xs text-muted-foreground">
            Keywords (separated by commas, 10 at most, case ignored)
          </Label>
          <Textarea
            id="trigger-keywords"
            rows={2}
            value={trigger.keywords}
            placeholder="rules, faq"
            onChange={(event) => onChange({ keywords: event.target.value })}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">A message…</Label>
            <Select
              value={trigger.match}
              onValueChange={(match) => onChange({ match: match === "exact" || match === "starts" ? match : "contains" })}
            >
              <SelectTrigger aria-label="How the keywords match" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(MATCHES) as KeywordMatch[]).map((match) => (
                  <SelectItem key={match} value={match}>
                    {MATCHES[match]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">In</Label>
            <ChannelPicker
              label="Channel the keywords are watched in"
              value={trigger.channelId}
              channels={data.channels}
              anyLabel="Any channel"
              onChange={(channelId) => onChange({ channelId })}
            />
          </div>
        </div>
      </div>
    );
  }

  if (kind === "member_role_added") {
    return (
      <div className="flex flex-col gap-1.5">
        <Label className="text-xs text-muted-foreground">Role</Label>
        <RolePicker
          label="Role that fires the automation"
          value={trigger.roleId}
          roles={data.roles}
          onChange={(roleId) => onChange({ roleId })}
        />
      </div>
    );
  }

  if (kind === "schedule") {
    return (
      <div className="flex max-w-xs flex-col gap-1.5">
        <Label htmlFor="trigger-minutes" className="text-xs text-muted-foreground">
          Every … minutes (15 to 10080)
        </Label>
        <Input
          id="trigger-minutes"
          type="number"
          min={LIMITS.minScheduleMinutes}
          max={LIMITS.maxScheduleMinutes}
          inputMode="numeric"
          value={trigger.everyMinutes}
          onChange={(event) => onChange({ everyMinutes: Number(event.target.value) })}
        />
      </div>
    );
  }

  return null;
}
