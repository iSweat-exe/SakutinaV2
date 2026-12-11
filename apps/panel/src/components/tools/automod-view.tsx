"use client";

import { useState } from "react";
import { ShieldCheck, SlidersHorizontal } from "runeicons-react";
import { saveAutomod } from "@/app/servers/[guildId]/auto-mod/actions";
import { StatTiles } from "@/components/kit/stat-tiles";
import { ChannelSelect } from "@/components/settings/channel-select";
import { RoleChips } from "@/components/settings/role-chips";
import { SaveBar } from "@/components/settings/save-bar";
import { SettingGroup, SettingRow } from "@/components/settings/setting-row";
import { useSave } from "@/components/tools/use-save";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { Automod, AutomodSettings } from "@/lib/panel-db/tools/tools-schema";

type Rule = "spam" | "links" | "words" | "mentions" | "caps" | "invites";

const RULES: ReadonlyArray<Readonly<{ key: Rule; label: string; hint: string }>> = [
  { key: "spam", label: "Spam", hint: "5 messages in 8 seconds, or the same message 3 times in 30: delete and mute" },
  { key: "mentions", label: "Mass mentions", hint: "More than 5 people mentioned at once: delete and mute" },
  { key: "invites", label: "Server invites", hint: "discord.gg and discord.com/invite links, from anyone: delete" },
  { key: "links", label: "Links from newcomers", hint: "Any link from a member who joined less than 7 days ago: delete" },
  { key: "caps", label: "Shouting", hint: "Messages of 11+ letters that are mostly capitals: delete" },
  { key: "words", label: "Banned words", hint: "Whole words from the list below: delete" },
];

const settingsOf = (automod: Automod): AutomodSettings => ({
  spam: automod.spam,
  links: automod.links,
  words: automod.words,
  mentions: automod.mentions,
  caps: automod.caps,
  invites: automod.invites,
  bannedWords: automod.bannedWords,
  muteMinutes: automod.muteMinutes,
  exemptRoleIds: automod.exemptRoleIds,
  logChannelId: automod.logChannelId,
});

/** The server's message filters: which rules run, the banned words, who is spared and where the bot reports. */
export function AutomodView({ guildId, automod }: Readonly<{ guildId: string; automod: Automod }>) {
  const saved = settingsOf(automod);
  const [draft, setDraft] = useState(saved);
  const [words, setWords] = useState(saved.bannedWords.join("\n"));
  const { busy, notice, setNotice, run } = useSave();
  const patch = (change: Partial<AutomodSettings>) => setDraft((value) => ({ ...value, ...change }));
  const parsedWords = words
    .split(/[\n,]/)
    .map((word) => word.trim().toLowerCase())
    .filter(Boolean);
  const next: AutomodSettings = { ...draft, bannedWords: [...new Set(parsedWords)].sort() };
  const dirty = JSON.stringify(next) !== JSON.stringify(saved);
  const canSave =
    next.bannedWords.length <= 100 &&
    next.bannedWords.every((word) => word.length <= 32) &&
    next.muteMinutes >= 1 &&
    next.muteMinutes <= 40320;

  return (
    <div className="flex flex-col gap-4">
      <StatTiles
        tiles={[
          {
            icon: ShieldCheck,
            tint: "rose",
            label: "Actions, last 7 days",
            value: automod.actions7d,
            note: "Messages removed or members muted",
          },
        ]}
      />
      <SettingGroup
        title="Rules"
        icon={ShieldCheck}
        tint="rose"
        description="Each rule is off until you turn it on. Moderators and administrators are never touched"
      >
        {RULES.map((rule) => (
          <SettingRow key={rule.key} label={rule.label} htmlFor={`automod-${rule.key}`} hint={rule.hint}>
            <Switch id={`automod-${rule.key}`} checked={draft[rule.key]} onCheckedChange={(on) => patch({ [rule.key]: on })} />
          </SettingRow>
        ))}
      </SettingGroup>
      <SettingGroup title="Details" icon={SlidersHorizontal} tint="amber" description="Words, mute length, exemptions and reports">
        <SettingRow
          label="Banned words"
          htmlFor="automod-words"
          hint={`One per line, up to 100 words of 32 characters (${parsedWords.length} now)`}
        >
          <Textarea id="automod-words" rows={5} value={words} onChange={(event) => setWords(event.target.value)} />
        </SettingRow>
        <SettingRow label="Mute length (minutes)" htmlFor="automod-mute" hint="For spam and mass mentions; 1 to 40320 (28 days)">
          <Input
            id="automod-mute"
            type="number"
            min={1}
            max={40320}
            value={draft.muteMinutes}
            onChange={(event) => patch({ muteMinutes: Number(event.target.value) })}
          />
        </SettingRow>
        <SettingRow label="Exempt roles" hint="Members with these roles are never filtered (up to 20)">
          <RoleChips
            label="Exempt roles"
            roles={automod.roles}
            value={draft.exemptRoleIds}
            max={20}
            onChange={(exemptRoleIds) => patch({ exemptRoleIds })}
          />
        </SettingRow>
        <ChannelSelect
          id="automod-log"
          label="Report channel"
          hint="Each removal is reported here (member, channel, rule); never the message"
          value={draft.logChannelId}
          channels={automod.channels}
          onChange={(logChannelId) => patch({ logChannelId })}
        />
      </SettingGroup>
      <SaveBar
        dirty={dirty}
        busy={busy}
        notice={notice}
        canSave={canSave}
        onSave={() => run(() => saveAutomod(guildId, next))}
        onCancel={() => {
          setDraft(saved);
          setWords(saved.bannedWords.join("\n"));
          setNotice(null);
        }}
      />
    </div>
  );
}
