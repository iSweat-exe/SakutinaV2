"use client";

import { ACTION_OPTIONS, NEW_FILTER, TEMPLATES, filterInput, hitsText, scopeText } from "@/lib/panel-db/automod/automod-format";
import { FILTER_LIMITS, type Filter, type FilterInput } from "@/lib/panel-db/automod/automod-schema";
import { Icon, Switch } from "@/v2";
import type { Named } from "./chips";

export function Filters({
  filters,
  roles,
  channels,
  onOpen,
  onToggle,
}: Readonly<{
  filters: readonly Filter[];
  roles: readonly Named[];
  channels: readonly Named[];
  /** Opens the drawer on a filter or on a draft, with a message to try it on. */
  onOpen: (filter: FilterInput, sample?: string) => void;
  onToggle: (filter: Filter) => void;
}>) {
  const nameIn = (items: readonly Named[]) => (id: string) => items.find((item) => item.id === id)?.name ?? null;
  const full = filters.length >= FILTER_LIMITS.count;

  return (
    <section aria-label="Custom filters">
      <div className="sh nxsh">
        <div>
          <h2 className="t">Custom filters</h2>
          <p>Your own regex patterns, limited to the channels and roles you choose.</p>
        </div>
        <button
          type="button"
          className="btn sm"
          disabled={full}
          title={full ? `A server can have ${FILTER_LIMITS.count} filters.` : undefined}
          onClick={() => onOpen(NEW_FILTER)}
        >
          <Icon name="plus" />
          New filter
        </button>
      </div>
      {filters.map((filter) => (
        <div key={filter.id} className={filter.enabled ? "nxrow" : "nxrow nxoff"}>
          <button type="button" className="nxopen grow" onClick={() => onOpen(filterInput(filter))}>
            <b>{filter.name}</b>
            <small className="nxmono">/{filter.pattern}/i</small>
            <small>
              {scopeText(filter.channelMode, filter.channelIds, "channels", nameIn(channels))} ·{" "}
              {scopeText(filter.roleMode, filter.roleIds, "roles", nameIn(roles))} ·{" "}
              {ACTION_OPTIONS.find((option) => option.value === filter.action)!.label}
            </small>
            {filter.error !== null && <small className="nxbad">The bot cannot use this pattern. Edit it.</small>}
          </button>
          <span className="amhit">{hitsText(filter.hits)}</span>
          <Switch checked={filter.enabled} label="Filter enabled" onChange={() => onToggle(filter)} />
        </div>
      ))}
      {filters.length === 0 && <p className="nxnote">No custom filter yet. Start from a template or write your own.</p>}
      <h3 className="nxtph">Templates</h3>
      <div className="nxtpl">
        {TEMPLATES.map((template) => {
          const added = filters.find((filter) => filter.pattern === template.pattern);

          return (
            <button
              key={template.name}
              type="button"
              className={added ? "nxt have" : "nxt"}
              disabled={!added && full}
              onClick={() =>
                added
                  ? onOpen(filterInput(added))
                  : onOpen({ ...NEW_FILTER, name: template.name, pattern: template.pattern }, template.sample)
              }
            >
              <span className="grow">
                <b>{template.name}</b>
                <small>{template.description}</small>
              </span>
              <span className="nxta">{added ? "Added" : "Use"}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
