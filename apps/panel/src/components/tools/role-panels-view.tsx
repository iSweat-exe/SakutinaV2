"use client";

import { useState } from "react";
import { Pencil, Plus, Trash, Users, X } from "runeicons-react";
import { removeRolePanel, saveRolePanel } from "@/app/servers/[guildId]/roles/actions";
import { Section } from "@/components/kit/section";
import { ChannelSelect } from "@/components/settings/channel-select";
import { SettingRow } from "@/components/settings/setting-row";
import { useSave } from "@/components/tools/use-save";
import { Status } from "@/components/kit/status";
import type { Tint } from "@/components/kit/tint";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { RolePanel, RolePanelInput, RolePanels } from "@/lib/panel-db/tools/tools-schema";
import { SwapLabel } from "@/components/kit/swap-label";

const EMPTY: RolePanelInput = { id: null, title: "", description: "", channelId: "", mode: "toggle", items: [] };

const STATUS: Record<RolePanel["status"], { label: string; tint: Tint }> = {
  pending: { label: "Publishing…", tint: "amber" },
  posted: { label: "Live", tint: "green" },
  failed: { label: "Failed: the bot cannot write in that channel", tint: "rose" },
};

/** Messages with buttons where members take or give back a role. The bot publishes and keeps them up to date. */
export function RolePanelsView({ guildId, data }: Readonly<{ guildId: string; data: RolePanels }>) {
  const [editing, setEditing] = useState<RolePanelInput | null>(null);
  const { busy, notice, setNotice, run } = useSave();
  const roleName = (id: string) => data.roles.find((role) => role.id === id)?.name ?? "Unknown role";
  const channelName = (id: string) => data.channels.find((channel) => channel.id === id)?.name ?? "unknown channel";
  const assignable = data.roles.filter((role) => role.assignable);

  if (editing) {
    const patch = (change: Partial<RolePanelInput>) => setEditing((value) => (value ? { ...value, ...change } : value));
    const used = new Set(editing.items.map((item) => item.roleId));
    const valid =
      editing.title.trim() !== "" &&
      editing.channelId !== "" &&
      editing.items.length >= 1 &&
      editing.items.every((item) => item.roleId !== "" && item.label.trim() !== "");

    return (
      <Section
        icon={Users}
        tint="violet"
        title={editing.id ? "Edit panel" : "New panel"}
        hint="Members press a button to take or give back the role"
        flush
      >
        <div className="@container divide-y">
          <SettingRow label="Title" htmlFor="rp-title" hint="Up to 80 characters">
            <Input id="rp-title" maxLength={80} value={editing.title} onChange={(event) => patch({ title: event.target.value })} />
          </SettingRow>
          <SettingRow label="Description" htmlFor="rp-description" hint="Optional, up to 300 characters">
            <Textarea
              id="rp-description"
              maxLength={300}
              value={editing.description}
              onChange={(event) => patch({ description: event.target.value })}
            />
          </SettingRow>
          <ChannelSelect
            id="rp-channel"
            label="Channel"
            hint="Where the message is posted"
            value={editing.channelId || null}
            channels={data.channels}
            required
            onChange={(channelId) => patch({ channelId: channelId ?? "" })}
          />
          <SettingRow label="Mode" htmlFor="rp-mode" hint="Several roles, or one at a time (taking one removes the others)">
            <Select value={editing.mode} onValueChange={(mode) => patch({ mode: mode === "single" ? "single" : "toggle" })}>
              <SelectTrigger id="rp-mode" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="toggle">Any number of roles</SelectItem>
                <SelectItem value="single">One role at a time</SelectItem>
              </SelectContent>
            </Select>
          </SettingRow>
          <div className="flex flex-col gap-2 px-4 py-3">
            <p className="text-xs text-muted-foreground">
              Buttons ({editing.items.length} of 20). Only roles the bot can give are offered.
            </p>
            {editing.items.map((item, index) => (
              <div key={index} className="flex items-center gap-2">
                <Select
                  value={item.roleId || undefined}
                  onValueChange={(roleId) =>
                    patch({ items: editing.items.map((entry, at) => (at === index ? { ...entry, roleId } : entry)) })
                  }
                >
                  <SelectTrigger aria-label={`Role of button ${index + 1}`} className="w-48">
                    <SelectValue placeholder="Choose a role" />
                  </SelectTrigger>
                  <SelectContent>
                    {assignable
                      .filter((role) => role.id === item.roleId || !used.has(role.id))
                      .map((role) => (
                        <SelectItem key={role.id} value={role.id}>
                          {role.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
                <Input
                  aria-label={`Label of button ${index + 1}`}
                  maxLength={40}
                  placeholder="Button label"
                  value={item.label}
                  onChange={(event) =>
                    patch({ items: editing.items.map((entry, at) => (at === index ? { ...entry, label: event.target.value } : entry)) })
                  }
                />
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove button ${index + 1}`}
                  onClick={() => patch({ items: editing.items.filter((_, at) => at !== index) })}
                >
                  <X />
                </Button>
              </div>
            ))}
            <div>
              <Button
                variant="outline"
                size="sm"
                disabled={editing.items.length >= 20 || assignable.length === used.size}
                onClick={() => patch({ items: [...editing.items, { roleId: "", label: "" }] })}
              >
                <Plus /> Add a role
              </Button>
            </div>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 border-t px-4 py-3">
          <p role="status" className={`text-sm ${notice?.tone === "error" ? "text-danger" : "text-muted-foreground"}`}>
            {notice?.text ?? ""}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" disabled={busy} onClick={() => (setEditing(null), setNotice(null))}>
              Cancel
            </Button>
            <Button
              disabled={busy || !valid}
              onClick={() =>
                run(
                  () => saveRolePanel(guildId, editing),
                  "Saved. The bot posts the message within seconds.",
                  () => setEditing(null),
                )
              }
            >
              <SwapLabel active={busy} idle="Save panel" busy="Saving…" />
            </Button>
          </div>
        </div>
      </Section>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{data.panels.length} of 10 panels.</p>
        <Button
          disabled={data.panels.length >= 10 || assignable.length === 0}
          onClick={() => (setNotice(null), setEditing({ ...EMPTY, channelId: data.channels[0]?.id ?? "" }))}
        >
          <Plus /> New panel
        </Button>
      </div>
      {assignable.length === 0 ? (
        <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
          The bot cannot give any role yet. Give it the Manage Roles permission and place its role above the roles members may take; this
          page updates within a few minutes.
        </p>
      ) : null}
      <p role="status" className={`min-h-5 text-sm ${notice?.tone === "error" ? "text-danger" : "text-muted-foreground"}`}>
        {notice?.text}
      </p>
      {data.panels.map((panel) => (
        <Section
          key={panel.id}
          icon={Users}
          tint="violet"
          title={panel.title}
          hint={`#${channelName(panel.channelId)} · ${panel.mode === "single" ? "one role at a time" : "any number of roles"}`}
          action={
            <Status dot tint={STATUS[panel.status].tint}>
              {STATUS[panel.status].label}
            </Status>
          }
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {panel.items.map((item) => `${item.label} · ${roleName(item.roleId)}`).join(", ")}
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => (
                  setNotice(null),
                  setEditing({
                    id: panel.id,
                    title: panel.title,
                    description: panel.description,
                    channelId: panel.channelId,
                    mode: panel.mode,
                    items: panel.items,
                  })
                )}
              >
                <Pencil /> Edit
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => run(() => removeRolePanel(guildId, panel.id), "Removed. The bot deletes the message within seconds.")}
              >
                <Trash /> Delete
              </Button>
            </div>
          </div>
        </Section>
      ))}
      {data.panels.length === 0 ? (
        <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
          No panel yet. Create one and the bot posts it in the channel you choose.
        </p>
      ) : null}
    </div>
  );
}
