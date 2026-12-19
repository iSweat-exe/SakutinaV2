"use client";

import { useState } from "react";
import { Check, MessageCircleWarning, Tag } from "runeicons-react";
import { saveTickets } from "@/app/servers/[guildId]/tickets/actions";
import { StatTiles } from "@/components/kit/stat-tiles";
import { ChannelSelect } from "@/components/settings/channel-select";
import { ListSelect } from "@/components/settings/list-select";
import { RoleChips } from "@/components/settings/role-chips";
import { SaveBar } from "@/components/settings/save-bar";
import { SettingGroup, SettingRow } from "@/components/settings/setting-row";
import { useSave } from "@/components/tools/use-save";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { Tickets, TicketsSettings } from "@/lib/panel-db/tools/tools-schema";

const settingsOf = (tickets: Tickets): TicketsSettings => ({
  enabled: tickets.enabled,
  categoryId: tickets.categoryId,
  supportRoleIds: tickets.supportRoleIds,
  logChannelId: tickets.logChannelId,
  maxOpen: tickets.maxOpen,
  panelTitle: tickets.panelTitle,
  panelText: tickets.panelText,
});

/** Private support channels opened from a button: who answers, where they are created, how many a member may have open. */
export function TicketsView({ guildId, tickets }: Readonly<{ guildId: string; tickets: Tickets }>) {
  const saved = settingsOf(tickets);
  const [draft, setDraft] = useState(saved);
  const { busy, notice, setNotice, run } = useSave();
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const canSave = draft.panelTitle.trim() !== "" && draft.panelText.trim() !== "" && (!draft.enabled || draft.supportRoleIds.length > 0);
  const patch = (change: Partial<TicketsSettings>) => setDraft((value) => ({ ...value, ...change }));

  return (
    <div className="flex flex-col gap-4">
      <StatTiles
        tiles={[
          { icon: Tag, tint: "violet", label: "Open now", value: tickets.openCount },
          { icon: Check, tint: "green", label: "Closed, last 30 days", value: tickets.closed30d },
        ]}
      />
      <SettingGroup title="Tickets" icon={Tag} tint="violet" description="A member opens a private channel with your support team">
        <SettingRow label="Allow tickets" htmlFor="tickets-enabled" hint="Off: the button and the commands refuse">
          <Switch id="tickets-enabled" checked={draft.enabled} onCheckedChange={(enabled) => patch({ enabled })} />
        </SettingRow>
        <SettingRow
          label="Support roles"
          hint={
            draft.enabled && draft.supportRoleIds.length === 0 ? (
              <span className="text-danger">Pick at least one: they see and answer every ticket.</span>
            ) : (
              "They see and answer every ticket"
            )
          }
        >
          <RoleChips
            label="Support roles"
            roles={tickets.roles}
            value={draft.supportRoleIds}
            max={10}
            onChange={(supportRoleIds) => patch({ supportRoleIds })}
          />
        </SettingRow>
        <ListSelect
          id="tickets-category"
          label="Category"
          hint="Where ticket channels are created"
          value={draft.categoryId}
          options={tickets.categories}
          noneLabel="Top of the channel list"
          onChange={(categoryId) => patch({ categoryId })}
        />
        <ChannelSelect
          id="tickets-log"
          label="Log channel"
          hint="Opened and closed tickets are announced here"
          value={draft.logChannelId}
          channels={tickets.channels}
          onChange={(logChannelId) => patch({ logChannelId })}
        />
        <SettingRow label="Open tickets per member" htmlFor="tickets-max" hint="Stops one person filling the category">
          <Select value={String(draft.maxOpen)} onValueChange={(value) => patch({ maxOpen: Number(value) })}>
            <SelectTrigger id="tickets-max" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[1, 2, 3, 4, 5].map((count) => (
                <SelectItem key={count} value={String(count)}>
                  {count}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingRow>
      </SettingGroup>
      <SettingGroup
        title="Panel message"
        icon={MessageCircleWarning}
        tint="blue"
        description="Posted by /ticket panel in the channel where members should ask for help"
      >
        <SettingRow label="Title" htmlFor="tickets-title" hint="Up to 80 characters">
          <Input
            id="tickets-title"
            maxLength={80}
            value={draft.panelTitle}
            onChange={(event) => patch({ panelTitle: event.target.value })}
          />
        </SettingRow>
        <SettingRow label="Text" htmlFor="tickets-text" hint="Up to 300 characters">
          <Textarea
            id="tickets-text"
            maxLength={300}
            value={draft.panelText}
            onChange={(event) => patch({ panelText: event.target.value })}
          />
        </SettingRow>
      </SettingGroup>
      {tickets.recent.length > 0 ? (
        <SettingGroup title="Recent tickets" description="The 20 latest; closed ones are erased after 30 days">
          {tickets.recent.map((ticket) => (
            <div key={ticket.number} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
              <span className="font-medium tabular-nums">#{String(ticket.number).padStart(4, "0")}</span>
              <span className="text-muted-foreground">{ticket.status === "open" ? "Open" : "Closed"}</span>
              <time className="text-xs text-muted-foreground" dateTime={ticket.createdAt}>
                {new Date(ticket.createdAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC
              </time>
            </div>
          ))}
        </SettingGroup>
      ) : null}
      <SaveBar
        dirty={dirty}
        busy={busy}
        notice={notice}
        canSave={canSave}
        onSave={() => run(() => saveTickets(guildId, draft), "Saved. Run /ticket panel in the channel members should use.")}
        onCancel={() => {
          setDraft(saved);
          setNotice(null);
        }}
      />
    </div>
  );
}
