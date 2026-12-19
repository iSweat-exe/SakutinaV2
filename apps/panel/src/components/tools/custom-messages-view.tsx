"use client";

import { useState } from "react";
import { MessageCircle, Pencil, Plus, Trash } from "runeicons-react";
import { removeCustomMessage, saveCustomMessage } from "@/app/servers/[guildId]/messages/actions";
import { Section } from "@/components/kit/section";
import { SettingRow } from "@/components/settings/setting-row";
import { useSave } from "@/components/tools/use-save";
import { Status } from "@/components/kit/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { MESSAGE_VARIABLES } from "@/lib/message-variables";
import type { CustomMessage, CustomMessageInput, CustomMessages } from "@/lib/panel-db/tools/tools-schema";
import { SwapLabel } from "@/components/kit/swap-label";

const EMPTY: CustomMessageInput = { id: null, name: "", trigger: "", match: "exact", response: "", enabled: true, cooldownSeconds: 30 };
const MATCH: Record<CustomMessage["match"], string> = { exact: "is exactly", starts: "starts with", contains: "contains" };

/** Automatic replies: when a message matches a trigger, the bot answers with the text. The messages themselves are never stored. */
export function CustomMessagesView({ guildId, data }: Readonly<{ guildId: string; data: CustomMessages }>) {
  const [editing, setEditing] = useState<CustomMessageInput | null>(null);
  const { busy, notice, setNotice, run } = useSave();

  if (editing) {
    const patch = (change: Partial<CustomMessageInput>) => setEditing((value) => (value ? { ...value, ...change } : value));
    const valid = /^[a-z0-9_-]{1,32}$/i.test(editing.name) && editing.trigger.trim() !== "" && editing.response.trim() !== "";

    return (
      <Section
        icon={MessageCircle}
        tint="blue"
        title={editing.id ? "Edit message" : "New message"}
        hint="The bot answers when a message matches the trigger"
        flush
      >
        <div className="@container divide-y">
          <SettingRow label="Name" htmlFor="cm-name" hint="Letters, digits, - and _ (32 characters); identifies the message here">
            <Input id="cm-name" maxLength={32} value={editing.name} onChange={(event) => patch({ name: event.target.value })} />
          </SettingRow>
          <SettingRow label="Trigger" htmlFor="cm-trigger" hint="Case and extra spaces are ignored (100 characters)">
            <Input id="cm-trigger" maxLength={100} value={editing.trigger} onChange={(event) => patch({ trigger: event.target.value })} />
          </SettingRow>
          <SettingRow label="When a message" htmlFor="cm-match" hint="How the trigger is compared with the message">
            <Select
              value={editing.match}
              onValueChange={(match) => patch({ match: match === "contains" || match === "starts" ? match : "exact" })}
            >
              <SelectTrigger id="cm-match" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(MATCH) as Array<keyof typeof MATCH>).map((key) => (
                  <SelectItem key={key} value={key}>
                    {MATCH[key]} the trigger
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </SettingRow>
          <SettingRow label="Reply" htmlFor="cm-response" hint="Up to 1500 characters">
            <Textarea
              id="cm-response"
              rows={4}
              maxLength={1500}
              value={editing.response}
              onChange={(event) => patch({ response: event.target.value })}
            />
            <div className="mt-2 flex flex-col gap-1.5">
              <p className="text-xs text-muted-foreground">
                Variables are filled in with the data of the member who triggers the reply. Click one to add it.
              </p>
              <div className="flex flex-wrap gap-1.5">
                {MESSAGE_VARIABLES.map((variable) => (
                  <Button
                    key={variable.name}
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 font-mono text-xs"
                    title={variable.description}
                    aria-label={`Add ${variable.name}: ${variable.description}`}
                    onClick={() => patch({ response: `${editing.response}\${${variable.name}}`.slice(0, 1500) })}
                  >
                    {"${" + variable.name + "}"}
                  </Button>
                ))}
              </div>
            </div>
          </SettingRow>
          <SettingRow label="Cooldown (seconds)" htmlFor="cm-cooldown" hint="Minimum time between two replies on this server, 0 to 3600">
            <Input
              id="cm-cooldown"
              type="number"
              min={0}
              max={3600}
              value={editing.cooldownSeconds}
              onChange={(event) => patch({ cooldownSeconds: Number(event.target.value) })}
            />
          </SettingRow>
          <SettingRow label="Active" htmlFor="cm-enabled" hint="Off: kept but never sent">
            <Switch id="cm-enabled" checked={editing.enabled} onCheckedChange={(enabled) => patch({ enabled })} />
          </SettingRow>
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
                  () => saveCustomMessage(guildId, editing),
                  "Saved.",
                  () => setEditing(null),
                )
              }
            >
              <SwapLabel active={busy} idle="Save message" busy="Saving…" />
            </Button>
          </div>
        </div>
      </Section>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {data.items.length} of {data.limit} messages.
        </p>
        <Button disabled={data.items.length >= data.limit} onClick={() => (setNotice(null), setEditing(EMPTY))}>
          <Plus /> New message
        </Button>
      </div>
      <p role="status" className={`min-h-5 text-sm ${notice?.tone === "error" ? "text-danger" : "text-muted-foreground"}`}>
        {notice?.text}
      </p>
      {data.items.map((item) => (
        <Section
          key={item.id}
          icon={MessageCircle}
          tint="blue"
          title={item.name}
          hint={`When a message ${MATCH[item.match]} "${item.trigger}"`}
          action={
            <Status dot tint={item.enabled ? "green" : "neutral"}>
              {item.enabled ? "Active" : "Off"}
            </Status>
          }
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <p className="min-w-0 flex-1 text-sm whitespace-pre-wrap text-muted-foreground">{item.response}</p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => (setNotice(null), setEditing(item))}>
                <Pencil /> Edit
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => run(() => removeCustomMessage(guildId, item.id), "Removed.")}
              >
                <Trash /> Delete
              </Button>
            </div>
          </div>
        </Section>
      ))}
      {data.items.length === 0 ? (
        <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
          No message yet. Add a trigger such as !rules and the reply the bot should give.
        </p>
      ) : null}
    </div>
  );
}
