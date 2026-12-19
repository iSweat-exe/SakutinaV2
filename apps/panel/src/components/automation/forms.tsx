"use client";

import { Plus, X } from "runeicons-react";
import { ChannelPicker, RolePicker } from "@/components/automation/pickers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  COMPARISONS,
  FIELDS,
  LIMITS,
  TEXT_VARIABLES,
  describeExpr,
  fieldOf,
  type BlockData,
  type CheckDraft,
  type KeywordMatch,
  type TriggerDraft,
  type TriggerKind,
} from "@/lib/automation/graph";
import type { Channel, Role } from "@/lib/panel-db/tools/tools-schema";

/** What a form needs to know about the server and the trigger it belongs to. */
export type Around = Readonly<{ trigger: TriggerKind; channels: readonly Channel[]; roles: readonly Role[] }>;

const MATCHES: Readonly<Record<KeywordMatch, string>> = {
  contains: "contains a keyword",
  starts: "starts with a keyword",
  exact: "is exactly a keyword",
};

export function Field({ label, htmlFor, children }: Readonly<{ label: string; htmlFor?: string; children: React.ReactNode }>) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={htmlFor} className="text-xs text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  );
}

function MessageText({ id, value, onChange }: Readonly<{ id: string; value: string; onChange: (value: string) => void }>) {
  return (
    <Field label="Text (500 characters)" htmlFor={id}>
      <Textarea id={id} rows={4} maxLength={500} value={value} onChange={(event) => onChange(event.target.value)} />
      <div className="flex flex-wrap gap-1.5">
        {TEXT_VARIABLES.map((variable) => (
          <Button
            key={variable.name}
            type="button"
            size="sm"
            variant="outline"
            className="h-7 px-2 font-mono text-xs"
            title={variable.description}
            aria-label={`Add {${variable.name}}: ${variable.description}`}
            onClick={() => onChange(`${value}{${variable.name}}`.slice(0, 500))}
          >
            {`{${variable.name}}`}
          </Button>
        ))}
      </div>
    </Field>
  );
}

function CheckRow({
  check,
  around,
  onChange,
  onRemove,
}: Readonly<{ check: CheckDraft; around: Around; onChange: (check: CheckDraft) => void; onRemove: (() => void) | null }>) {
  const { trigger } = around;
  const field = fieldOf(trigger, check.field) ?? FIELDS[trigger][0]!;
  const operators = COMPARISONS[field.kind];

  return (
    <div className="flex flex-col gap-2 rounded-lg border p-2.5">
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant={check.negate ? "default" : "outline"}
          size="sm"
          aria-pressed={check.negate}
          title="Invert this check"
          onClick={() => onChange({ ...check, negate: !check.negate })}
        >
          NOT
        </Button>
        <Select
          value={field.name}
          onValueChange={(name) => {
            const next = fieldOf(trigger, name) ?? field;

            onChange({ ...check, field: name, cmp: COMPARISONS[next.kind][0]!.value, value: "" });
          }}
        >
          <SelectTrigger aria-label="Field" className="w-full min-w-0 flex-1">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FIELDS[trigger].map((entry) => (
              <SelectItem key={entry.name} value={entry.name}>
                {entry.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant="ghost"
          size="icon"
          className="size-8 shrink-0"
          disabled={!onRemove}
          aria-label="Remove this check"
          onClick={onRemove ?? undefined}
        >
          <X />
        </Button>
      </div>
      <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-2">
        <Select
          value={check.cmp}
          onValueChange={(cmp) => onChange({ ...check, cmp: operators.find((entry) => entry.value === cmp)?.value ?? check.cmp })}
        >
          <SelectTrigger aria-label="Comparison" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {operators.map((entry) => (
              <SelectItem key={entry.value} value={entry.value}>
                {entry.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {field.picker === "channel" ? (
          <ChannelPicker
            label="Value"
            value={check.value || null}
            channels={around.channels}
            onChange={(id) => onChange({ ...check, value: id ?? "" })}
          />
        ) : field.picker === "role" ? (
          <RolePicker label="Value" value={check.value || null} roles={around.roles} onChange={(id) => onChange({ ...check, value: id })} />
        ) : (
          <Input
            aria-label="Value"
            type={field.kind === "number" ? "number" : "text"}
            inputMode={field.kind === "number" ? "numeric" : undefined}
            maxLength={100}
            value={check.value}
            onChange={(event) => onChange({ ...check, value: event.target.value })}
          />
        )}
      </div>
    </div>
  );
}

const UNITS = [
  { value: "1", label: "seconds" },
  { value: "60", label: "minutes" },
  { value: "3600", label: "hours" },
] as const;

function DelayInput({ id, seconds, onChange }: Readonly<{ id: string; seconds: number; onChange: (seconds: number) => void }>) {
  const unit = seconds % 3600 === 0 && seconds > 0 ? 3600 : seconds % 60 === 0 && seconds > 0 ? 60 : 1;

  return (
    <div className="flex gap-2">
      <Input
        id={id}
        type="number"
        min={1}
        inputMode="numeric"
        className="w-28"
        value={seconds / unit}
        onChange={(event) => onChange(Math.round(Number(event.target.value) * unit))}
      />
      <Select value={String(unit)} onValueChange={(next) => onChange(Math.round((seconds / unit) * Number(next)))}>
        <SelectTrigger aria-label="Unit" className="w-36">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {UNITS.map((entry) => (
            <SelectItem key={entry.value} value={entry.value}>
              {entry.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** The form of one block. `id` only keeps the labels of two blocks apart. */
export function BlockForm({
  id,
  block,
  around,
  onChange,
}: Readonly<{ id: string; block: BlockData; around: Around; onChange: (block: BlockData) => void }>) {
  switch (block.type) {
    case "send_message":
      return (
        <div className="flex flex-col gap-3">
          <Field label="Channel">
            <ChannelPicker
              label="Channel"
              value={block.channelId}
              channels={around.channels}
              allowEvent={around.trigger === "message_keyword"}
              onChange={(channelId) => onChange({ ...block, channelId })}
            />
          </Field>
          <MessageText id={`${id}-text`} value={block.text} onChange={(text) => onChange({ ...block, text })} />
          <p className="text-xs text-muted-foreground">Mentions in the text never notify anyone.</p>
        </div>
      );
    case "add_role":
    case "remove_role":
      return (
        <div className="flex flex-col gap-3">
          <Field label="Role (only roles the bot can give)">
            <RolePicker
              label="Role"
              value={block.roleId}
              roles={around.roles}
              assignableOnly
              onChange={(roleId) => onChange({ ...block, roleId })}
            />
          </Field>
          {around.trigger === "schedule" ? (
            <p className="text-xs text-danger">A schedule has no member: this block cannot run. Pick another trigger or delete it.</p>
          ) : null}
        </div>
      );
    case "log":
      return (
        <div className="flex flex-col gap-3">
          <Field label="Line (200 characters)" htmlFor={`${id}-log`}>
            <Input
              id={`${id}-log`}
              maxLength={200}
              value={block.text}
              onChange={(event) => onChange({ ...block, text: event.target.value })}
            />
          </Field>
          <p className="text-xs text-muted-foreground">
            Shown in this page&apos;s log and kept for 30 days with the server&apos;s audit trail.
          </p>
        </div>
      );
    case "delay":
      return (
        <div className="flex flex-col gap-3">
          <Field label="Delay" htmlFor={`${id}-delay`}>
            <DelayInput id={`${id}-delay`} seconds={block.seconds} onChange={(seconds) => onChange({ ...block, seconds })} />
          </Field>
          <p className="text-xs text-muted-foreground">
            10 seconds to 6 hours, 3 delays and 6 hours in total. The wait is kept by the bot&apos;s database: it survives a restart, and
            editing the automation cancels it.
          </p>
        </div>
      );
    case "condition":
      return block.raw ? (
        <p className="rounded-md border border-dashed p-2 text-xs text-muted-foreground">
          This condition was written outside the editor and is kept as it is: {describeExpr(block.raw, around.trigger)}
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {block.checks.length > 1 ? (
            <Select value={block.join} onValueChange={(join) => onChange({ ...block, join: join === "or" ? "or" : "and" })}>
              <SelectTrigger aria-label="How the checks combine" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="and">All of these are true (AND)</SelectItem>
                <SelectItem value="or">Any of these is true (OR)</SelectItem>
              </SelectContent>
            </Select>
          ) : null}
          {block.checks.map((check) => (
            <CheckRow
              key={check.key}
              check={check}
              around={around}
              onChange={(next) => onChange({ ...block, checks: block.checks.map((entry) => (entry.key === check.key ? next : entry)) })}
              onRemove={
                block.checks.length > 1
                  ? () => onChange({ ...block, checks: block.checks.filter((entry) => entry.key !== check.key) })
                  : null
              }
            />
          ))}
          <Button
            variant="outline"
            size="sm"
            className="self-start"
            disabled={block.checks.length >= LIMITS.checks}
            onClick={() => {
              const first = FIELDS[around.trigger][0]!;

              onChange({
                ...block,
                checks: [
                  ...block.checks,
                  { key: crypto.randomUUID(), negate: false, field: first.name, cmp: COMPARISONS[first.kind][0]!.value, value: "" },
                ],
              });
            }}
          >
            <Plus /> Add a check
          </Button>
          <p className="text-xs text-muted-foreground">
            Link the <strong>True</strong> output to what happens when the checks pass, and <strong>False</strong> to what happens
            otherwise.
          </p>
        </div>
      );
  }
}

/** The settings of the trigger: which event, and its own fields. */
export function TriggerForm({
  trigger,
  around,
  onChange,
}: Readonly<{ trigger: TriggerDraft; around: Pick<Around, "channels" | "roles">; onChange: (change: Partial<TriggerDraft>) => void }>) {
  if (trigger.kind === "message_keyword") {
    return (
      <div className="flex flex-col gap-3">
        <Field label="Keywords (separated by commas, 10 at most, case ignored)" htmlFor="trigger-keywords">
          <Textarea
            id="trigger-keywords"
            rows={2}
            value={trigger.keywords}
            placeholder="rules, faq"
            onChange={(event) => onChange({ keywords: event.target.value })}
          />
        </Field>
        <Field label="A message…">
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
        </Field>
        <Field label="In">
          <ChannelPicker
            label="Channel the keywords are watched in"
            value={trigger.channelId}
            channels={around.channels}
            anyLabel="Any channel"
            onChange={(channelId) => onChange({ channelId })}
          />
        </Field>
      </div>
    );
  }

  if (trigger.kind === "member_role_added") {
    return (
      <Field label="Role">
        <RolePicker
          label="Role that fires the automation"
          value={trigger.roleId}
          roles={around.roles}
          onChange={(roleId) => onChange({ roleId })}
        />
      </Field>
    );
  }

  if (trigger.kind === "schedule") {
    return (
      <Field label={`Every … minutes (${LIMITS.minScheduleMinutes} to ${LIMITS.maxScheduleMinutes})`} htmlFor="trigger-minutes">
        <Input
          id="trigger-minutes"
          type="number"
          min={LIMITS.minScheduleMinutes}
          max={LIMITS.maxScheduleMinutes}
          inputMode="numeric"
          value={trigger.everyMinutes}
          onChange={(event) => onChange({ everyMinutes: Number(event.target.value) })}
        />
      </Field>
    );
  }

  return null;
}
