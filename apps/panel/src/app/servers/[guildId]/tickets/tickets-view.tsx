"use client";

import { useState } from "react";
import { saveTickets } from "@/app/servers/[guildId]/tickets/actions";
import { timeAgo } from "@/lib/format";
import type { Tickets, TicketsSettings } from "@/lib/panel-db/tools/tools-schema";
import {
  ChannelDropdown,
  Dropdown,
  EmptyState,
  Input,
  KpiStrip,
  PageHeader,
  RoleChips,
  SaveStatus,
  Segmented,
  Stepper,
  Switch,
  Tag,
  Textarea,
  useAutoSave,
} from "@/v2";

const TOP = "__top__";
type Filter = "all" | "open" | "closed";

/** Where tickets open, who answers, what the panel says; the latest tickets beside it (the bot opens and closes them). Every change autosaves. */
export function TicketsView({ guildId, serverName, tickets }: Readonly<{ guildId: string; serverName: string; tickets: Tickets }>) {
  const [form, setForm] = useState<TicketsSettings>({
    enabled: tickets.enabled,
    categoryId: tickets.categoryId,
    supportRoleIds: tickets.supportRoleIds,
    logChannelId: tickets.logChannelId,
    maxOpen: tickets.maxOpen,
    panelTitle: tickets.panelTitle,
    panelText: tickets.panelText,
  });
  const [filter, setFilter] = useState<Filter>("all");
  const [now] = useState(() => new Date());
  const patch = (change: Partial<TicketsSettings>) => setForm((value) => ({ ...value, ...change }));

  const noRole = form.enabled && form.supportRoleIds.length === 0;
  const valid = form.panelTitle.trim() !== "" && form.panelText.trim() !== "" && !noRole;
  // While something is missing the last complete version is kept, so nothing the database would refuse is ever sent.
  const [sent, setSent] = useState(form);
  if (valid && sent !== form) setSent(form);
  const state = useAutoSave(
    sent,
    async (value) => {
      const result = await saveTickets(guildId, value);
      if (!result.ok) throw new Error(result.message);
    },
    { label: "tickets" },
  );

  const open = tickets.recent.filter((t) => t.status === "open").length;
  const closed = tickets.recent.length - open;
  const list = tickets.recent.filter((t) => filter === "all" || t.status === filter);

  return (
    <div className="pg-tickets">
      <PageHeader title="Tickets" description={`${serverName} · Private help channels opened by members`}>
        <span className="tksw">
          {form.enabled ? "Allowed" : "Off"}
          <Switch checked={form.enabled} label="Allow tickets" onChange={(enabled) => patch({ enabled })} />
        </span>
        <SaveStatus state={state} />
      </PageHeader>
      <KpiStrip
        items={[
          { label: "Open now", value: tickets.openCount, context: "waiting for a reply" },
          { label: "Closed, 30 d", value: tickets.closed30d, context: "erased after 30 days" },
          { label: "Per member", value: form.maxOpen, context: "open at once, at most" },
        ]}
      />
      <div className="cols2">
        <section className="col colA" aria-label="Tickets">
          <div className="sh">
            <div>
              <h2 className="t">Recent tickets</h2>
              <p>The 20 latest. The bot opens and closes them.</p>
            </div>
          </div>
          <Segmented
            label="Filter tickets"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: `All ${tickets.recent.length}` },
              { value: "open", label: `Open ${open}` },
              { value: "closed", label: `Closed ${closed}` },
            ]}
          />
          <div className="feed">
            {list.map((ticket) => (
              <div className={ticket.status === "closed" ? "row closed" : "row"} key={ticket.number}>
                <span className="grow">
                  <b>Ticket #{String(ticket.number).padStart(4, "0")}</b>
                  <small>
                    {ticket.status === "open" ? "Opened" : "Closed"}{" "}
                    {timeAgo(new Date(ticket.status === "open" ? ticket.createdAt : (ticket.closedAt ?? ticket.createdAt)), now)}
                  </small>
                </span>
                <Tag tone={ticket.status === "open" ? "ac" : undefined}>{ticket.status === "open" ? "Open" : "Closed"}</Tag>
              </div>
            ))}
          </div>
          {list.length === 0 && <EmptyState icon="ticket" title="Nothing here" hint="Quiet is good." />}
        </section>
        <section className="col colB" aria-label="Ticket settings">
          <div className="sh">
            <div>
              <h2 className="t">Setup</h2>
              <p>Where tickets open and who answers.</p>
            </div>
          </div>
          <div className="fx">
            <div className="fld2">
              <span className="lb">Support roles</span>
              <span className={noRole ? "hn bad" : "hn"}>
                {noRole ? "Pick at least one: they see and answer every ticket." : "They see and answer every ticket."}
              </span>
              <RoleChips
                label="Support roles"
                roles={tickets.roles}
                value={form.supportRoleIds}
                max={10}
                onChange={(supportRoleIds) => patch({ supportRoleIds })}
              />
            </div>
            <div className="fld2">
              <span className="lb">Category</span>
              <Dropdown
                label="Category"
                value={form.categoryId ?? TOP}
                options={[
                  { value: TOP, label: "Top of the channel list" },
                  ...tickets.categories.map((c) => ({ value: c.id, label: c.name })),
                ]}
                onChange={(next) => patch({ categoryId: next === TOP ? null : next })}
              />
            </div>
            <div className="fld2">
              <span className="lb">Log channel</span>
              <span className="hn">Opened and closed tickets are announced here.</span>
              <ChannelDropdown
                label="Log channel"
                value={form.logChannelId}
                channels={tickets.channels}
                onChange={(logChannelId) => patch({ logChannelId })}
              />
            </div>
            <div className="set">
              <span className="grow">
                <b>Open per member</b>
                <small>Stops one person filling the category.</small>
              </span>
              <Stepper label="Open tickets per member" value={form.maxOpen} min={1} max={5} onChange={(maxOpen) => patch({ maxOpen })} />
            </div>
            <div className="fld2">
              <div className="lr">
                <span className="lb">Panel title</span>
                <span className="hn">{form.panelTitle.length}/80</span>
              </div>
              <Input
                aria-label="Panel title"
                maxLength={80}
                invalid={form.panelTitle.trim() === ""}
                value={form.panelTitle}
                onChange={(event) => patch({ panelTitle: event.target.value })}
              />
            </div>
            <div className="fld2">
              <div className="lr">
                <span className="lb">Panel text</span>
                <span className="hn">{form.panelText.length}/300</span>
              </div>
              <Textarea
                aria-label="Panel text"
                maxLength={300}
                invalid={form.panelText.trim() === ""}
                value={form.panelText}
                onChange={(event) => patch({ panelText: event.target.value })}
              />
            </div>
            <div className="fld2">
              <span className="lb">Preview</span>
              <div className="msgp">
                <span className="pfp bot">SA</span>
                <span>
                  <span className="who">
                    Sakutina <span className="tag">BOT</span>
                  </span>
                  <b className="ptitle">{form.panelTitle || "Title"}</b>
                  <p>{form.panelText || "Text"}</p>
                </span>
              </div>
              <span className="hn">Post it with /ticket panel in the channel members should use.</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
