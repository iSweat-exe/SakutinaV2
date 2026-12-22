"use client";

import { useState } from "react";
import { ACTION_OPTIONS, patternError } from "@/lib/panel-db/automod/automod-format";
import { FILTER_LIMITS, type FilterInput, type ScopeMode } from "@/lib/panel-db/automod/automod-schema";
import { Dropdown, Icon } from "@/v2";
import { Choice } from "../moderation/choice";
import { HoldButton } from "../moderation/hold-button";
import { useDialog } from "../moderation/use-dialog";
import { Chips, type Named } from "./chips";
import { usePatternTest, type PatternTest } from "./use-pattern-test";

const SCOPES = [
  { value: "all", label: "All" },
  { value: "only", label: "Only" },
  { value: "except", label: "Except" },
] as const;

const RESULTS: Readonly<Record<PatternTest, string>> = {
  idle: "Type a message to check the pattern against it.",
  match: "Matches: this message would be deleted.",
  none: "No match: this message would stay.",
  slow: "This pattern takes too long to try here.",
};

export function FilterDrawer({
  initial,
  sample,
  botError,
  roles,
  channels,
  onClose,
  onSave,
  onDelete,
}: Readonly<{
  initial: FilterInput;
  sample: string;
  /** Why the bot refused the stored pattern, if it did. */
  botError: string | null;
  roles: readonly Named[];
  channels: readonly Named[];
  onClose: () => void;
  onSave: (filter: FilterInput) => void;
  onDelete: () => void;
}>) {
  const { ref, onKeyDown } = useDialog(onClose);
  const [filter, setFilter] = useState<FilterInput>(() => ({
    ...initial,
    channelIds: initial.channelIds.filter((id) => channels.some((channel) => channel.id === id)),
    roleIds: initial.roleIds.filter((id) => roles.some((role) => role.id === id)),
  }));
  const [message, setMessage] = useState(sample);
  const set = <K extends keyof FilterInput>(key: K, value: FilterInput[K]) => setFilter((current) => ({ ...current, [key]: value }));
  const editing = filter.id !== null;
  const local = filter.pattern ? patternError(filter.pattern) : null;
  const refused = local === null && botError !== null && filter.pattern === initial.pattern;
  const error = local ?? (refused ? "The bot cannot use this pattern. Simplify it." : null);
  const result = usePatternTest(local ? "" : filter.pattern, message);
  const why = !filter.name.trim()
    ? "Give the filter a name"
    : !filter.pattern
      ? "Write a pattern"
      : local
        ? "Fix the pattern"
        : filter.channelMode !== "all" && filter.channelIds.length === 0
          ? "Add a channel"
          : filter.roleMode !== "all" && filter.roleIds.length === 0
            ? "Add a role"
            : "";

  const scope = (label: "Channels" | "Roles", mode: ScopeMode, ids: readonly string[], items: readonly Named[]) => {
    const [modeKey, idsKey] = label === "Channels" ? (["channelMode", "channelIds"] as const) : (["roleMode", "roleIds"] as const);

    return (
      <div className="nxf">
        <span>{label}</span>
        <Choice label={label} value={mode} onChange={(next) => set(modeKey, next)} options={SCOPES} />
        {mode !== "all" && (
          <Chips
            items={items}
            value={ids}
            add={label === "Channels" ? "Add channel" : "Add role"}
            onAdd={(item) => set(idsKey, [...ids, item.id])}
            onRemove={(item) =>
              set(
                idsKey,
                ids.filter((id) => id !== item.id),
              )
            }
          />
        )}
      </div>
    );
  };

  return (
    <div className="ov vov" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div ref={ref} className="vdr" role="dialog" aria-modal="true" aria-label="Custom filter" tabIndex={-1} onKeyDown={onKeyDown}>
        <header>
          <div className="grow">
            <h2>{editing ? "Edit filter" : "New filter"}</h2>
            <p>Matching messages are deleted.</p>
          </div>
          <button type="button" className="icb" aria-label="Close" onClick={onClose}>
            <Icon name="x" />
          </button>
        </header>
        <div className="vxvb">
          <label className="nxf">
            <span>Name</span>
            <input
              className="nxin"
              type="text"
              data-autofocus
              maxLength={FILTER_LIMITS.name}
              value={filter.name}
              onChange={(event) => set("name", event.target.value)}
            />
          </label>
          <label className="nxf">
            <span>Regex pattern</span>
            <input
              className={error ? "nxin nxmono err" : "nxin nxmono"}
              type="text"
              spellCheck={false}
              placeholder="free\s*nitro"
              maxLength={FILTER_LIMITS.pattern}
              aria-invalid={error !== null}
              value={filter.pattern}
              onChange={(event) => set("pattern", event.target.value)}
            />
            <p className={error ? "nxnote bad" : "nxnote"}>{error ?? "Not case sensitive. No slashes around it."}</p>
          </label>
          <label className="nxf">
            <span>Test a message</span>
            <input className="nxin" type="text" value={message} onChange={(event) => setMessage(event.target.value)} />
            <p className={result === "match" ? "nxnote ok" : "nxnote"} role="status">
              {RESULTS[result]}
            </p>
          </label>
          {scope("Channels", filter.channelMode, filter.channelIds, channels)}
          {scope("Roles", filter.roleMode, filter.roleIds, roles)}
          <div className="nxf">
            <span>Then</span>
            <Dropdown label="Then" value={filter.action} onChange={(action) => set("action", action)} options={ACTION_OPTIONS} />
          </div>
        </div>
        <footer>
          {editing && (
            <HoldButton className="btn ghost" hint="Hold to delete" onConfirm={onDelete}>
              Delete
            </HoldButton>
          )}
          <span className="why" role="status">
            {why}
          </span>
          <button type="button" className="btn quiet" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className={why ? "btn off" : "btn"}
            aria-disabled={why ? true : undefined}
            onClick={() => !why && onSave({ ...filter, name: filter.name.trim() })}
          >
            {editing ? "Save filter" : "Create filter"}
          </button>
        </footer>
      </div>
    </div>
  );
}
