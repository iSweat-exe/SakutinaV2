"use client";

import type { ReactNode } from "react";
import {
  COMPARISONS,
  EVENT_CHANNEL,
  FIELDS,
  LIMITS,
  EMBED_CATEGORIES,
  EMBED_DM,
  EMBED_TONES,
  TRIGGER_KINDS,
  TRIGGER_LABELS,
  describeExpr,
  fieldOf,
  hasEventChannel,
  hasMember,
  previewText,
  variablesFor,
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
  allowDm,
  anyLabel,
  invalid,
  onChange,
}: Readonly<{
  label: string;
  value: string | null;
  channels: readonly Channel[];
  allowEvent?: boolean;
  allowDm?: boolean;
  anyLabel?: string;
  invalid?: boolean;
  onChange: (id: string | null) => void;
}>) {
  const ANY = "__any__";
  const known = value === null || value === EVENT_CHANNEL || value === EMBED_DM || channels.some((channel) => channel.id === value);
  const options = [
    ...(anyLabel ? [{ value: ANY, label: anyLabel }] : []),
    ...(allowEvent ? [{ value: EVENT_CHANNEL, label: "The channel of the event" }] : []),
    ...(allowDm ? [{ value: EMBED_DM, label: "The member's direct messages" }] : []),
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

const HELPERS: ReadonlyArray<Readonly<{ code: string; description: string }>> = [
  { code: "{random:1-100}", description: "A random whole number in the range" },
  { code: "{pick:red|green|blue}", description: "One of the options, chosen at random" },
  { code: "{if:user.level>=10|veteran|rookie}", description: "Text that depends on a condition" },
  { code: "{user.job|none}", description: "A value, or your own fallback when it is empty" },
];

const GROUPS = ["Member", "Profile", "Server", "Date", "Event"] as const;

/**
 * A text with its variables: buttons that insert them (only the ones this trigger fills), helper syntaxes, and a preview with sample
 * values. The same syntax is understood by the bot for every text of the automation.
 */
function TextBox({
  label,
  value,
  max,
  around,
  single,
  placeholder,
  invalid,
  onChange,
}: Readonly<{
  label: string;
  value: string;
  max: number;
  around: Pick<Around, "trigger">;
  single?: boolean;
  placeholder?: string;
  invalid?: boolean;
  onChange: (value: string) => void;
}>) {
  const available = variablesFor(around.trigger);
  const add = (code: string) => onChange(`${value}${code}`.slice(0, max));

  return (
    <Field label={label} error={invalid}>
      {single ? (
        <input
          className={`ti2${invalid ? " err" : ""}`}
          type="text"
          aria-label={label}
          placeholder={placeholder}
          maxLength={max}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <textarea
          className={`ta${invalid ? " err" : ""}`}
          aria-label={label}
          placeholder={placeholder}
          maxLength={max}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {value.includes("{") ? <span className="hint">Preview: {previewText(value) || "…"}</span> : null}
      <details className="vdet">
        <summary>Variables</summary>
        {GROUPS.map((group) => {
          const items = available.filter((variable) => variable.group === group);

          return items.length === 0 ? null : (
            <div key={group} className="vrow">
              <span>{group}</span>
              {items.map((variable) => (
                <button
                  key={variable.name}
                  type="button"
                  className="vr"
                  title={variable.description}
                  aria-label={`Add {${variable.name}}: ${variable.description}`}
                  onClick={() => add(`{${variable.name}}`)}
                >{`{${variable.name}}`}</button>
              ))}
            </div>
          );
        })}
        <div className="vrow">
          <span>Helpers</span>
          {HELPERS.map((helper) => (
            <button
              key={helper.code}
              type="button"
              className="vr"
              title={helper.description}
              aria-label={`Add ${helper.code}: ${helper.description}`}
              onClick={() => add(helper.code)}
            >
              {helper.code}
            </button>
          ))}
        </div>
        <span className="hint">
          A variable this trigger does not fill shows a neutral value. Add <code>|fallback</code> to choose it yourself.
        </span>
      </details>
    </Field>
  );
}

function MessageText({
  value,
  around,
  onChange,
}: Readonly<{ value: string; around: Pick<Around, "trigger">; onChange: (value: string) => void }>) {
  return <TextBox label="Message" value={value} max={500} around={around} placeholder="Write the message…" onChange={onChange} />;
}

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: Readonly<{ label: string; value: T; options: ReadonlyArray<Readonly<{ value: T; label: string }>>; onChange: (value: T) => void }>) {
  return <Dropdown<T> label={label} options={[...options]} value={value} onChange={onChange} />;
}

const title = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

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
              allowEvent={hasEventChannel(around.trigger)}
              invalid={invalid && block.channelId === null}
              onChange={(channelId) => onChange({ ...block, channelId })}
            />
          </Field>
          <MessageText value={block.text} around={around} onChange={(text) => onChange({ ...block, text })} />
          <span className="hint">Mentions in the text never notify anyone.</span>
        </>
      );
    case "send_embed":
      return (
        <>
          <Field label="Where">
            <ChannelPicker
              label="Where"
              value={block.channelId}
              channels={around.channels}
              allowEvent={hasEventChannel(around.trigger)}
              allowDm={hasMember(around.trigger)}
              invalid={invalid && block.channelId === null}
              onChange={(channelId) => onChange({ ...block, channelId })}
            />
          </Field>
          <TextBox
            label="Title"
            value={block.title}
            max={100}
            around={around}
            single
            placeholder="Optional"
            onChange={(title) => onChange({ ...block, title })}
          />
          <TextBox
            label="Text"
            value={block.text}
            max={500}
            around={around}
            invalid={invalid && block.text.trim() === ""}
            placeholder="Write the card…"
            onChange={(text) => onChange({ ...block, text })}
          />
          <TextBox
            label="Footer"
            value={block.footer}
            max={100}
            around={around}
            single
            placeholder="Optional"
            onChange={(footer) => onChange({ ...block, footer })}
          />
          <Choice
            label="Colour"
            value={block.tone === "none" ? block.category : block.tone}
            options={[
              ...EMBED_CATEGORIES.map((category) => ({ value: category, label: `${title(category)} colour` })),
              ...EMBED_TONES.map((tone) => ({ value: tone, label: `${title(tone)} (overrides the colour)` })),
            ]}
            onChange={(value) =>
              onChange(
                (EMBED_TONES as readonly string[]).includes(value)
                  ? { ...block, tone: value as (typeof EMBED_TONES)[number] }
                  : { ...block, tone: "none", category: value as (typeof EMBED_CATEGORIES)[number] },
              )
            }
          />
          {hasMember(around.trigger) ? (
            <Choice
              label="Thumbnail"
              value={block.thumbnail}
              options={[
                { value: "none", label: "None" },
                { value: "avatar", label: "The member's avatar" },
                { value: "server_icon", label: "The server's icon" },
              ]}
              onChange={(thumbnail) => onChange({ ...block, thumbnail })}
            />
          ) : (
            <Choice
              label="Thumbnail"
              value={block.thumbnail === "avatar" ? "none" : block.thumbnail}
              options={[
                { value: "none", label: "None" },
                { value: "server_icon", label: "The server's icon" },
              ]}
              onChange={(thumbnail) => onChange({ ...block, thumbnail })}
            />
          )}
          <span className="hint">Direct messages that cannot be delivered (closed messages) are skipped and noted in the logs.</span>
        </>
      );
    case "send_dm":
      return (
        <>
          <MessageText value={block.text} around={around} onChange={(text) => onChange({ ...block, text })} />
          <span className="hint">If the member closed their direct messages, the step is skipped and noted in the logs.</span>
        </>
      );
    case "webhook_post":
      return (
        <>
          <Field label="Channel">
            <ChannelPicker
              label="Channel"
              value={block.channelId}
              channels={around.channels}
              allowEvent={hasEventChannel(around.trigger)}
              invalid={invalid && block.channelId === null}
              onChange={(channelId) => onChange({ ...block, channelId })}
            />
          </Field>
          <TextBox
            label="Sender name"
            value={block.username}
            max={80}
            around={around}
            single
            onChange={(username) => onChange({ ...block, username })}
          />
          <MessageText value={block.text} around={around} onChange={(text) => onChange({ ...block, text })} />
          <span className="hint">
            The bot creates its own webhook in the channel the first time (it needs the Manage Webhooks permission).
          </span>
        </>
      );
    case "set_nickname":
      return (
        <>
          <TextBox
            label="Nickname"
            value={block.nickname}
            max={32}
            around={around}
            single
            onChange={(nickname) => onChange({ ...block, nickname })}
          />
          <span className="hint">Skipped for members the bot cannot manage (the owner, higher roles). 32 characters at most.</span>
        </>
      );
    case "give_coins":
      return (
        <>
          <Field label="Coins (1 to 1000)">
            <input
              className={`ti2 num${invalid && !(block.amount >= 1 && block.amount <= 1000) ? " err" : ""}`}
              type="text"
              inputMode="numeric"
              aria-label="Coins"
              value={block.amount}
              onChange={(event) => onChange({ ...block, amount: Number(event.target.value.replace(/\D/g, "")) })}
            />
          </Field>
          <TextBox
            label="Reason"
            value={block.reason}
            max={100}
            around={around}
            single
            onChange={(reason) => onChange({ ...block, reason })}
          />
          <span className="hint">
            Paid out of the server&apos;s reserve, never created: it stops when the reserve or the daily reward budget is spent. A member
            receives it once per hour and per automation at most, and every payment is written to the log.
          </span>
        </>
      );
    case "add_reaction":
      return (
        <Field label="Emoji">
          <input
            className={`ti2${invalid && block.emoji.trim() === "" ? " err" : ""}`}
            type="text"
            aria-label="Emoji"
            maxLength={64}
            placeholder="👍"
            value={block.emoji}
            onChange={(event) => onChange({ ...block, emoji: event.target.value.replace(/\s/g, "") })}
          />
          <span className="hint">A standard emoji, or a custom one as &lt;:name:id&gt;.</span>
        </Field>
      );
    case "pin_message":
      return <span className="hint">Pins the message that fired the automation (the bot needs the Manage Messages permission).</span>;
    case "create_thread":
      return (
        <TextBox
          label="Thread name"
          value={block.name}
          max={100}
          around={around}
          single
          onChange={(name) => onChange({ ...block, name })}
        />
      );
    case "rename_channel":
      return (
        <>
          <Field label="Channel">
            <ChannelPicker
              label="Channel"
              value={block.channelId}
              channels={around.channels}
              invalid={invalid && block.channelId === null}
              onChange={(channelId) => onChange({ ...block, channelId })}
            />
          </Field>
          <TextBox
            label="New name"
            value={block.name}
            max={100}
            around={around}
            single
            placeholder="members-{server.members}"
            onChange={(name) => onChange({ ...block, name })}
          />
          <span className="hint">Discord allows two renames every ten minutes: the bot renames a channel at most once every five.</span>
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
          {!hasMember(around.trigger) ? (
            <span className="hint bad">This trigger has no member to reach: this step cannot run. Pick another trigger or delete it.</span>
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
      {trigger.kind === "voice_join" || trigger.kind === "voice_leave" ? (
        <Field label="In">
          <ChannelPicker
            label="Voice channel"
            value={trigger.channelId}
            channels={around.channels}
            anyLabel="Any voice channel"
            onChange={(channelId) => onChange({ channelId })}
          />
        </Field>
      ) : null}
      {trigger.kind === "reaction_add" ? (
        <>
          <Field label="Emoji">
            <input
              className="ti2"
              type="text"
              aria-label="Emoji to watch"
              maxLength={64}
              placeholder="Any emoji"
              value={trigger.emoji}
              onChange={(event) => onChange({ emoji: event.target.value.replace(/\s/g, "") })}
            />
            <span className="hint">Leave empty for any emoji. Only the emoji and the channel are read, never the message.</span>
          </Field>
          <Field label="In">
            <ChannelPicker
              label="Channel the reactions are watched in"
              value={trigger.channelId}
              channels={around.channels}
              anyLabel="Any channel"
              onChange={(channelId) => onChange({ channelId })}
            />
          </Field>
        </>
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
