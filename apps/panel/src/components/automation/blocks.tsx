"use client";

import { ArrowDown, ArrowUp, Clock, FileText, GitBranch, MessageCircle, Plus, Trash, UserMinus, UserPlus, X } from "runeicons-react";
import type { IconComponent } from "runeicons-react";
import { ChannelPicker, RolePicker } from "@/components/automation/pickers";
import { IconTile } from "@/components/kit/icon-tile";
import type { Tint } from "@/components/kit/tint";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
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
  newStep,
  type CheckDraft,
  type StepDraft,
  type StepType,
  type TriggerKind,
} from "@/lib/automation/graph";
import type { Channel, Role } from "@/lib/panel-db/tools/tools-schema";
import { cn } from "@/lib/utils";

/** What every block needs to know about its surroundings. */
export type Surroundings = Readonly<{ trigger: TriggerKind; channels: readonly Channel[]; roles: readonly Role[]; blocks: number }>;

const KINDS: Readonly<Record<StepType, Readonly<{ label: string; icon: IconComponent; tint: Tint }>>> = {
  send_message: { label: "Send a message", icon: MessageCircle, tint: "blue" },
  add_role: { label: "Give a role", icon: UserPlus, tint: "green" },
  remove_role: { label: "Remove a role", icon: UserMinus, tint: "rose" },
  log: { label: "Write to the log", icon: FileText, tint: "teal" },
  delay: { label: "Wait", icon: Clock, tint: "amber" },
  condition: { label: "If … then … otherwise", icon: GitBranch, tint: "violet" },
};

const ADDABLE: readonly StepType[] = ["send_message", "add_role", "remove_role", "log", "delay", "condition"];

/** The frame shared by every block: an icon, a title, its controls and its body. */
export function Block({
  icon,
  tint,
  title,
  controls,
  children,
}: Readonly<{ icon: IconComponent; tint: Tint; title: string; controls?: React.ReactNode; children?: React.ReactNode }>) {
  return (
    <div className="rounded-lg border bg-card">
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <IconTile icon={icon} tint={tint} size="sm" />
        <h3 className="min-w-0 flex-1 truncate text-sm font-medium">{title}</h3>
        {controls}
      </div>
      {children ? <div className="flex flex-col gap-3 p-3">{children}</div> : null}
    </div>
  );
}

/** A thin vertical link between two blocks, so a flow reads from top to bottom. */
export function Connector() {
  return <div aria-hidden className="mx-auto h-4 w-px bg-border" />;
}

function Field({ label, htmlFor, children }: Readonly<{ label: string; htmlFor?: string; children: React.ReactNode }>) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={htmlFor} className="text-xs text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  );
}

function Controls({
  onUp,
  onDown,
  onRemove,
  name,
}: Readonly<{ onUp: (() => void) | null; onDown: (() => void) | null; onRemove: () => void; name: string }>) {
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <Button variant="ghost" size="icon" className="size-8" disabled={!onUp} aria-label={`Move ${name} up`} onClick={onUp ?? undefined}>
        <ArrowUp />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="size-8"
        disabled={!onDown}
        aria-label={`Move ${name} down`}
        onClick={onDown ?? undefined}
      >
        <ArrowDown />
      </Button>
      <Button variant="ghost" size="icon" className="size-8" aria-label={`Delete ${name}`} onClick={onRemove}>
        <Trash />
      </Button>
    </div>
  );
}

function MessageText({ id, value, onChange }: Readonly<{ id: string; value: string; onChange: (value: string) => void }>) {
  return (
    <Field label="Text (500 characters)" htmlFor={id}>
      <Textarea id={id} rows={3} maxLength={500} value={value} onChange={(event) => onChange(event.target.value)} />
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
  trigger,
  channels,
  roles,
  onChange,
  onRemove,
}: Readonly<{
  check: CheckDraft;
  trigger: TriggerKind;
  channels: readonly Channel[];
  roles: readonly Role[];
  onChange: (check: CheckDraft) => void;
  onRemove: (() => void) | null;
}>) {
  const field = fieldOf(trigger, check.field) ?? FIELDS[trigger][0]!;
  const operators = COMPARISONS[field.kind];

  return (
    <div className="grid gap-2 @lg:grid-cols-[auto_minmax(0,1fr)_minmax(0,9rem)_minmax(0,1fr)_auto] @lg:items-center">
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
        <SelectTrigger aria-label="Field" className="w-full">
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
          channels={channels}
          onChange={(id) => onChange({ ...check, value: id ?? "" })}
        />
      ) : field.picker === "role" ? (
        <RolePicker label="Value" value={check.value || null} roles={roles} onChange={(id) => onChange({ ...check, value: id })} />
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
      <Button
        variant="ghost"
        size="icon"
        className="size-8"
        disabled={!onRemove}
        aria-label="Remove this check"
        onClick={onRemove ?? undefined}
      >
        <X />
      </Button>
    </div>
  );
}

function StepBlock({
  step,
  around,
  onChange,
  onRemove,
  onUp,
  onDown,
}: Readonly<{
  step: StepDraft;
  around: Surroundings;
  onChange: (step: StepDraft) => void;
  onRemove: () => void;
  onUp: (() => void) | null;
  onDown: (() => void) | null;
}>) {
  const kind = KINDS[step.type];
  const controls = <Controls name={kind.label.toLowerCase()} onUp={onUp} onDown={onDown} onRemove={onRemove} />;

  switch (step.type) {
    case "send_message":
      return (
        <Block icon={kind.icon} tint={kind.tint} title={kind.label} controls={controls}>
          <Field label="Channel">
            <ChannelPicker
              label="Channel"
              value={step.channelId}
              channels={around.channels}
              allowEvent={around.trigger === "message_keyword"}
              onChange={(channelId) => onChange({ ...step, channelId })}
            />
          </Field>
          <MessageText id={`${step.key}-text`} value={step.text} onChange={(text) => onChange({ ...step, text })} />
          <p className="text-xs text-muted-foreground">Mentions in the text never notify anyone.</p>
        </Block>
      );
    case "add_role":
    case "remove_role":
      return (
        <Block icon={kind.icon} tint={kind.tint} title={kind.label} controls={controls}>
          <Field label="Role (only roles the bot can give)">
            <RolePicker
              label="Role"
              value={step.roleId}
              roles={around.roles}
              assignableOnly
              onChange={(roleId) => onChange({ ...step, roleId })}
            />
          </Field>
          {around.trigger === "schedule" ? (
            <p className="text-xs text-danger">A schedule has no member: this block cannot run. Pick another trigger or delete it.</p>
          ) : null}
        </Block>
      );
    case "log":
      return (
        <Block icon={kind.icon} tint={kind.tint} title={kind.label} controls={controls}>
          <Field label="Line (200 characters)" htmlFor={`${step.key}-log`}>
            <Input
              id={`${step.key}-log`}
              maxLength={200}
              value={step.text}
              onChange={(event) => onChange({ ...step, text: event.target.value })}
            />
          </Field>
          <p className="text-xs text-muted-foreground">
            Shown in this page&apos;s log and kept for 30 days with the server&apos;s audit trail.
          </p>
        </Block>
      );
    case "delay":
      return (
        <Block icon={kind.icon} tint={kind.tint} title={kind.label} controls={controls}>
          <Field label="Delay" htmlFor={`${step.key}-delay`}>
            <DelayInput id={`${step.key}-delay`} seconds={step.seconds} onChange={(seconds) => onChange({ ...step, seconds })} />
          </Field>
          <p className="text-xs text-muted-foreground">
            10 seconds to 6 hours, 3 delays and 6 hours in total. The wait is kept by the bot&apos;s database: it survives a restart, and
            editing the automation cancels it.
          </p>
        </Block>
      );
    case "condition":
      return (
        <Block icon={kind.icon} tint={kind.tint} title="If" controls={controls}>
          {step.raw ? (
            <p className="rounded-md border border-dashed p-2 text-xs text-muted-foreground">
              This condition was written outside the editor and is kept as it is: {describeExpr(step.raw, around.trigger)}
            </p>
          ) : (
            <div className="@container flex flex-col gap-2">
              {step.checks.length > 1 ? (
                <Select value={step.join} onValueChange={(join) => onChange({ ...step, join: join === "or" ? "or" : "and" })}>
                  <SelectTrigger aria-label="How the checks combine" className="w-full @lg:w-64">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="and">All of these are true (AND)</SelectItem>
                    <SelectItem value="or">Any of these is true (OR)</SelectItem>
                  </SelectContent>
                </Select>
              ) : null}
              {step.checks.map((check) => (
                <CheckRow
                  key={check.key}
                  check={check}
                  trigger={around.trigger}
                  channels={around.channels}
                  roles={around.roles}
                  onChange={(next) => onChange({ ...step, checks: step.checks.map((entry) => (entry.key === check.key ? next : entry)) })}
                  onRemove={
                    step.checks.length > 1
                      ? () => onChange({ ...step, checks: step.checks.filter((entry) => entry.key !== check.key) })
                      : null
                  }
                />
              ))}
              <Button
                variant="outline"
                size="sm"
                className="self-start"
                disabled={step.checks.length >= LIMITS.checks}
                onClick={() => {
                  const first = FIELDS[around.trigger][0]!;

                  onChange({
                    ...step,
                    checks: [
                      ...step.checks,
                      { key: crypto.randomUUID(), negate: false, field: first.name, cmp: COMPARISONS[first.kind][0]!.value, value: "" },
                    ],
                  });
                }}
              >
                <Plus /> Add a check
              </Button>
            </div>
          )}
          <div className="grid gap-3 @container md:grid-cols-2">
            <Branch title="Then" tone="border-tint-green">
              <StepList steps={step.then} around={around} onChange={(then) => onChange({ ...step, then })} />
            </Branch>
            <Branch title="Otherwise" tone="border-tint-rose">
              <StepList steps={step.otherwise} around={around} onChange={(otherwise) => onChange({ ...step, otherwise })} />
            </Branch>
          </div>
        </Block>
      );
  }
}

function Branch({ title, tone, children }: Readonly<{ title: string; tone: string; children: React.ReactNode }>) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-2 border-l-2 pl-3", tone)}>
      <p className="text-xs font-medium text-muted-foreground">{title}</p>
      {children}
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

/**
 * A sequence of blocks, top to bottom. A condition ends its sequence (what follows lives in its two branches), so nothing can be
 * added after one, and a block cannot be moved past one.
 */
export function StepList({
  steps,
  around,
  onChange,
}: Readonly<{ steps: readonly StepDraft[]; around: Surroundings; onChange: (steps: StepDraft[]) => void }>) {
  const ended = steps.at(-1)?.type === "condition";
  const full = around.blocks >= LIMITS.nodes;

  return (
    <div className="flex flex-col">
      {steps.map((step, index) => (
        <div key={step.key} className="flex flex-col">
          {index > 0 ? <Connector /> : null}
          <StepBlock
            step={step}
            around={around}
            onChange={(next) => onChange(steps.map((entry) => (entry.key === step.key ? next : entry)))}
            onRemove={() => onChange(steps.filter((entry) => entry.key !== step.key))}
            onUp={index > 0 && step.type !== "condition" ? () => onChange(swap(steps, index - 1)) : null}
            onDown={
              index < steps.length - 1 && steps[index + 1]!.type !== "condition" && step.type !== "condition"
                ? () => onChange(swap(steps, index))
                : null
            }
          />
        </div>
      ))}
      {ended ? null : (
        <>
          {steps.length > 0 ? <Connector /> : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="self-start" disabled={full}>
                <Plus /> Add a block
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {ADDABLE.map((type) => {
                const kind = KINDS[type];
                const Icon = kind.icon;

                return (
                  <DropdownMenuItem key={type} onSelect={() => onChange([...steps, newStep(type, crypto.randomUUID(), around.trigger)])}>
                    <Icon /> {kind.label}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
          {full ? <p className="mt-1 text-xs text-muted-foreground">An automation has {LIMITS.nodes} blocks at most.</p> : null}
        </>
      )}
    </div>
  );
}

function swap(steps: readonly StepDraft[], index: number): StepDraft[] {
  const next = [...steps];

  [next[index], next[index + 1]] = [next[index + 1]!, next[index]!];

  return next;
}
