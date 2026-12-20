"use client";

import type { ReactNode } from "react";
import {
  COMPARISONS,
  EVENT_CHANNEL,
  FIELDS,
  LIMITS,
  TEXT_VARIABLES,
  TRIGGER_KINDS,
  TRIGGER_LABELS,
  describeExpr,
  fieldOf,
  type BlockData,
  type CheckDraft,
  type KeywordMatch,
  type TriggerDraft,
  type TriggerKind,
} from "@/lib/automation/graph";
import type { Channel, Role } from "@/lib/panel-db/tools/tools-schema";
import { Dropdown, Segmented } from "@/v2/primitives";
import { Icon } from "@/v2/icon";

/** What a form needs to know about the server and the trigger it belongs to. */
export type Around = Readonly<{ trigger: TriggerKind; channels: readonly Channel[]; roles: readonly Role[] }>;

const MATCHES: ReadonlyArray<Readonly<{ value: KeywordMatch; label: string }>> = [
  { value: "contains", label: "contains a keyword" },
  { value: "starts", label: "starts with a keyword" },
  { value: "exact", label: "is exactly a keyword" },
];

export function Field({ label, error, children }: Readonly<{ label?: string; error?: boolean; children: ReactNode }>) {
  return (
    <div className={`f2${error ? " bad" : ""}`}>
      {label ? <span className="fl2">{label}</span> : null}
      {children}
    </div>
  );
}

function ChannelPicker({
  label,
  value,
  channels,
  allowEvent,
  anyLabel,
  invalid,
  onChange,
}: Readonly<{
  label: string;
  value: string | null;
  channels: readonly Channel[];
  allowEvent?: boolean;
  anyLabel?: string;
  invalid?: boolean;
  onChange: (id: string | null) => void;
}>) {
  const ANY = "__any__";
  const known = value === null || value === EVENT_CHANNEL || channels.some((channel) => channel.id === value);
  const options = [
    ...(anyLabel ? [{ value: ANY, label: anyLabel }] : []),
    ...(allowEvent ? [{ value: EVENT_CHANNEL, label: "The channel of the message" }] : []),
    ...channels.map((channel) => ({ value: channel.id, label: `#${channel.name}`, hint: channel.category ?? undefined })),
    ...(known || value === null ? [] : [{ value, label: "Unknown channel (deleted?)" }]),
  ];

  return (
    <Dropdown
      label={label}
      options={options}
      value={value ?? (anyLabel ? ANY : null)}
      placeholder="Choose a channel"
      invalid={invalid}
      onChange={(next) => onChange(next === ANY ? null : next)}
    />
  );
}

function RolePicker({
  label,
  value,
  roles,
  assignableOnly,
  invalid,
  onChange,
}: Readonly<{
  label: string;
  value: string | null;
  roles: readonly Role[];
  assignableOnly?: boolean;
  invalid?: boolean;
  onChange: (id: string) => void;
}>) {
  const known = value === null || roles.some((role) => role.id === value);
  const options = [
    ...roles
      .filter((role) => !assignableOnly || role.assignable || role.id === value)
      .map((role) => ({ value: role.id, label: role.name })),
    ...(known || value === null ? [] : [{ value, label: "Unknown role (deleted?)" }]),
  ];

  return <Dropdown label={label} options={options} value={value} placeholder="Choose a role" invalid={invalid} onChange={onChange} />;
}

function MessageText({ value, onChange }: Readonly<{ value: string; onChange: (value: string) => void }>) {
  return (
    <Field label="Message">
      <textarea
        className="ta"
        aria-label="Message"
        placeholder="Write the message…"
        maxLength={500}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <div className="vrow">
        <span>Insert</span>
        {TEXT_VARIABLES.map((variable) => (
          <button
            key={variable.name}
            type="button"
            className="vr"
            title={variable.description}
            aria-label={`Add {${variable.name}}: ${variable.description}`}
            onClick={() => onChange(`${value}{${variable.name}}`.slice(0, 500))}
          >{`{${variable.name}}`}</button>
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
    <div className="chk2">
      <div className="chk2h">
        <button
          type="button"
          className={`vr${check.negate ? " on" : ""}`}
          aria-pressed={check.negate}
          title="Invert this check"
          onClick={() => onChange({ ...check, negate: !check.negate })}
        >
          NOT
        </button>
        <span className="grow">
          <Dropdown
            label="Field"
            small
            value={field.name}
            options={FIELDS[trigger].map((entry) => ({ value: entry.name, label: entry.label }))}
            onChange={(name) => {
              const next = fieldOf(trigger, name) ?? field;

              onChange({ ...check, field: name, cmp: COMPARISONS[next.kind][0]!.value, value: "" });
            }}
          />
        </span>
        <button type="button" className="icb" aria-label="Remove this check" disabled={!onRemove} onClick={onRemove ?? undefined}>
          <Icon name="x" />
        </button>
      </div>
      <div className="chk2b">
        <Dropdown
          label="Comparison"
          small
          value={check.cmp}
          options={operators.map((entry) => ({ value: entry.value, label: entry.label }))}
          onChange={(cmp) => onChange({ ...check, cmp })}
        />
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
          <input
            className="ti2"
            aria-label="Value"
            type="text"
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

type Unit = "1" | "60" | "3600";

function DelayInput({ seconds, invalid, onChange }: Readonly<{ seconds: number; invalid: boolean; onChange: (seconds: number) => void }>) {
  const unit: Unit = seconds % 3600 === 0 && seconds > 0 ? "3600" : seconds % 60 === 0 && seconds > 0 ? "60" : "1";
  const factor = Number(unit);

  return (
    <div className="wrow">
      <input
        className={`ti2 num${invalid ? " err" : ""}`}
        type="text"
        inputMode="numeric"
        aria-label="Duration"
        value={seconds / factor}
        onChange={(event) => onChange(Math.round(Number(event.target.value.replace(/[^\d.]/g, "")) * factor))}
      />
      <Segmented<Unit>
        label="Unit"
        value={unit}
        options={[
          { value: "1", label: "Sec" },
          { value: "60", label: "Min" },
          { value: "3600", label: "Hr" },
        ]}
        onChange={(next) => onChange(Math.round((seconds / factor) * Number(next)))}
      />
    </div>
  );
}

/** The form of one step. `invalid` marks the fields that still stop the automation from being saved. */
export function BlockForm({
  block,
  around,
  invalid,
  onChange,
}: Readonly<{ block: BlockData; around: Around; invalid: boolean; onChange: (block: BlockData) => void }>) {
  switch (block.type) {
    case "send_message":
      return (
        <>
          <Field label="Channel">
            <ChannelPicker
              label="Channel"
              value={block.channelId}
              channels={around.channels}
              allowEvent={around.trigger === "message_keyword"}
              invalid={invalid && block.channelId === null}
              onChange={(channelId) => onChange({ ...block, channelId })}
            />
          </Field>
          <MessageText value={block.text} onChange={(text) => onChange({ ...block, text })} />
          <span className="hint">Mentions in the text never notify anyone.</span>
        </>
      );
    case "add_role":
    case "remove_role":
      return (
        <>
          <Field label="Role">
            <RolePicker
              label="Role"
              value={block.roleId}
              roles={around.roles}
              assignableOnly
              invalid={invalid && block.roleId === null}
              onChange={(roleId) => onChange({ ...block, roleId })}
            />
            <span className="hint">Only roles the bot can give are listed.</span>
          </Field>
          {around.trigger === "schedule" ? (
            <span className="hint bad">A schedule has no member: this step cannot run. Pick another trigger or delete it.</span>
          ) : null}
        </>
      );
    case "log":
      return (
        <>
          <Field label="Log entry">
            <textarea
              className={`ta${invalid && block.text.trim() === "" ? " err" : ""}`}
              aria-label="Log entry"
              placeholder="What should be logged?"
              maxLength={200}
              value={block.text}
              onChange={(event) => onChange({ ...block, text: event.target.value })}
            />
          </Field>
          <span className="hint">Shown in the automation log and kept for 30 days with the server&apos;s audit trail.</span>
        </>
      );
    case "delay":
      return (
        <>
          <Field label="Duration">
            <DelayInput seconds={block.seconds} invalid={invalid} onChange={(seconds) => onChange({ ...block, seconds })} />
            <span className="hint">
              Between 10 seconds and 6 hours, 3 waits and 6 hours in total. The wait survives a restart; editing the automation cancels it.
            </span>
          </Field>
        </>
      );
    case "condition":
      return block.raw ? (
        <span className="hint">
          This condition was written outside the editor and is kept as it is: {describeExpr(block.raw, around.trigger)}
        </span>
      ) : (
        <>
          {block.checks.length > 1 ? (
            <Field label="Checks">
              <Segmented<"and" | "or">
                label="How the checks combine"
                value={block.join}
                options={[
                  { value: "and", label: "All are true" },
                  { value: "or", label: "Any is true" },
                ]}
                onChange={(join) => onChange({ ...block, join })}
              />
            </Field>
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
          <button
            type="button"
            className="btn soft"
            style={{ alignSelf: "flex-start" }}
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
            <Icon name="plus" /> Add a check
          </button>
          <span className="hint">Link the Yes output to what happens when the checks pass, and No to what happens otherwise.</span>
        </>
      );
  }
}

/** The settings of the trigger: which event, and its own fields. */
export function TriggerForm({
  trigger,
  around,
  invalid,
  onRetarget,
  onChange,
}: Readonly<{
  trigger: TriggerDraft;
  around: Pick<Around, "channels" | "roles">;
  invalid: boolean;
  onRetarget: (kind: TriggerKind) => void;
  onChange: (change: Partial<TriggerDraft>) => void;
}>) {
  return (
    <>
      <Field label="When">
        <Dropdown<TriggerKind>
          label="Trigger"
          value={trigger.kind}
          options={TRIGGER_KINDS.map((kind) => ({ value: kind, label: TRIGGER_LABELS[kind].name, hint: TRIGGER_LABELS[kind].hint }))}
          onChange={onRetarget}
        />
      </Field>
      {trigger.kind === "message_keyword" ? (
        <>
          <Field label="Keywords">
            <textarea
              className={`ta${invalid && trigger.keywords.trim() === "" ? " err" : ""}`}
              aria-label="Keywords"
              placeholder="rules, faq"
              value={trigger.keywords}
              onChange={(event) => onChange({ keywords: event.target.value })}
            />
            <span className="hint">Separated by commas, {LIMITS.keywords} at most, case ignored.</span>
          </Field>
          <Field label="A message…">
            <Dropdown<KeywordMatch>
              label="How the keywords match"
              value={trigger.match}
              options={[...MATCHES]}
              onChange={(match) => onChange({ match })}
            />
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
        </>
      ) : null}
      {trigger.kind === "member_role_added" ? (
        <Field label="Role">
          <RolePicker
            label="Role that fires the automation"
            value={trigger.roleId}
            roles={around.roles}
            invalid={invalid && trigger.roleId === null}
            onChange={(roleId) => onChange({ roleId })}
          />
        </Field>
      ) : null}
      {trigger.kind === "schedule" ? (
        <Field label={`Every … minutes (${LIMITS.minScheduleMinutes} to ${LIMITS.maxScheduleMinutes})`}>
          <input
            className="ti2 num"
            type="text"
            inputMode="numeric"
            aria-label="Minutes between runs"
            value={trigger.everyMinutes}
            onChange={(event) => onChange({ everyMinutes: Number(event.target.value.replace(/\D/g, "")) })}
          />
        </Field>
      ) : null}
    </>
  );
}
