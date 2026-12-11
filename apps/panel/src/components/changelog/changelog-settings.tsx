"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveChangelog } from "@/app/servers/[guildId]/changelog/actions";
import { FileText } from "runeicons-react";
import { SaveBar } from "@/components/settings/save-bar";
import { SettingGroup, SettingRow } from "@/components/settings/setting-row";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { Changelog } from "@/lib/panel-db/changelog/changelog-schema";

const NO_CHANNEL = "none";

/** Turn the announcement on and choose where the bot posts each new version (once per version). */
export function ChangelogSettings({ guildId, changelog }: Readonly<{ guildId: string; changelog: Changelog }>) {
  const router = useRouter();
  const [saving, startSaving] = useTransition();
  const saved = { enabled: changelog.enabled, channel: changelog.channelId ?? NO_CHANNEL };
  const [draft, setDraft] = useState(saved);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const dirty = draft.enabled !== saved.enabled || draft.channel !== saved.channel;
  const canSave = !draft.enabled || draft.channel !== NO_CHANNEL;

  function save() {
    setNotice(null);
    startSaving(async () => {
      const result = await saveChangelog(guildId, {
        enabled: draft.enabled,
        channelId: draft.channel === NO_CHANNEL ? null : draft.channel,
      });
      setNotice(result.ok ? { tone: "ok", text: "Saved. The bot posts within 5 minutes." } : { tone: "error", text: result.message });
      router.refresh();
    });
  }

  return (
    <>
      <SettingGroup title="Announcement" icon={FileText} tint="blue" description="Each version is posted once">
        <SettingRow label="Post new versions" htmlFor="changelog-enabled" hint="Announce new versions">
          <Switch
            id="changelog-enabled"
            checked={draft.enabled}
            onCheckedChange={(enabled) => setDraft((value) => ({ ...value, enabled }))}
          />
        </SettingRow>
        <SettingRow label="Channel" htmlFor="changelog-channel" hint="Where notes are posted">
          <Select value={draft.channel} onValueChange={(channel) => setDraft((value) => ({ ...value, channel }))}>
            <SelectTrigger id="changelog-channel" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_CHANNEL}>None</SelectItem>
              {changelog.textChannels.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  #{item.name}
                  {item.category ? ` · ${item.category}` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingRow>
      </SettingGroup>
      <SaveBar
        dirty={dirty}
        busy={saving}
        notice={notice}
        canSave={canSave}
        onSave={save}
        onCancel={() => {
          setDraft(saved);
          setNotice(null);
        }}
      />
    </>
  );
}
