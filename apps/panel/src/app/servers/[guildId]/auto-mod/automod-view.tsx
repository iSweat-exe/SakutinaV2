"use client";

import { useMemo, useState } from "react";
import { saveAutomod } from "@/app/servers/[guildId]/auto-mod/actions";
import type { Automod, AutomodSettings } from "@/lib/panel-db/tools/tools-schema";
import { ChannelDropdown, Input, KpiStrip, PageHeader, RoleChips, SaveStatus, Section, Switch, Textarea, Tile, useAutoSave } from "@/v2";
import type { IconName } from "@/v2";

type Rule = "spam" | "links" | "words" | "mentions" | "caps" | "invites";

const RULES: ReadonlyArray<Readonly<{ key: Rule; label: string; hint: string; icon: IconName }>> = [
  { key: "spam", label: "Spam", hint: "5 messages in 8 seconds, or the same message 3 times in 30: delete and mute.", icon: "message" },
  { key: "mentions", label: "Mass mentions", hint: "More than 5 people mentioned at once: delete and mute.", icon: "users" },
  { key: "invites", label: "Server invites", hint: "discord.gg and discord.com/invite links, from anyone: delete.", icon: "link" },
  { key: "links", label: "Links from newcomers", hint: "Any link from a member who joined less than 7 days ago: delete.", icon: "user" },
  { key: "caps", label: "Shouting", hint: "Messages of 11+ letters that are mostly capitals: delete.", icon: "alert" },
  { key: "words", label: "Banned words", hint: "Whole words from the list below: delete.", icon: "flag" },
];

const MUTE = { min: 1, max: 40320 } as const;

/** Which rules run, the banned words, who is spared and where the bot reports; every change autosaves. */
export function AutomodView({ guildId, serverName, automod }: Readonly<{ guildId: string; serverName: string; automod: Automod }>) {
  const [rules, setRules] = useState<Record<Rule, boolean>>({
    spam: automod.spam,
    links: automod.links,
    words: automod.words,
    mentions: automod.mentions,
    caps: automod.caps,
    invites: automod.invites,
  });
  const [words, setWords] = useState(automod.bannedWords.join("\n"));
  const [muteMinutes, setMuteMinutes] = useState(automod.muteMinutes);
  const [exemptRoleIds, setExemptRoleIds] = useState<readonly string[]>(automod.exemptRoleIds);
  const [logChannelId, setLogChannelId] = useState(automod.logChannelId);

  const parsedWords = useMemo(
    () =>
      [
        ...new Set(
          words
            .split(/[\n,]/)
            .map((word) => word.trim().toLowerCase())
            .filter(Boolean),
        ),
      ].sort(),
    [words],
  );
  const valid =
    parsedWords.length <= 100 && parsedWords.every((word) => word.length <= 32) && muteMinutes >= MUTE.min && muteMinutes <= MUTE.max;
  // While the form is invalid the saved baseline is kept, so nothing the database would refuse is ever sent.
  const draft = useMemo<AutomodSettings>(
    () => ({ ...rules, bannedWords: parsedWords, muteMinutes, exemptRoleIds, logChannelId }),
    [rules, parsedWords, muteMinutes, exemptRoleIds, logChannelId],
  );
  const [sent, setSent] = useState(draft);
  if (valid && sent !== draft) setSent(draft);

  const state = useAutoSave(
    sent,
    async (value) => {
      const result = await saveAutomod(guildId, value);
      if (!result.ok) throw new Error(result.message);
    },
    { label: "Auto-Mod settings" },
  );
  const on = RULES.filter((rule) => rules[rule.key]).length;

  return (
    <>
      <PageHeader title="Auto-Mod" description={`${serverName} · Rules that act on messages before a moderator has to`}>
        <SaveStatus state={state} />
      </PageHeader>
      <KpiStrip
        items={[
          { label: "Actions, 7 d", value: automod.actions7d.toLocaleString("en-GB"), context: "Messages removed or members muted" },
          { label: "Rules on", value: `${on} of ${RULES.length}`, context: "Each one has its own switch" },
        ]}
      />
      <Section title="Rules" caption="Each rule is off until you turn it on. Moderators and administrators are never touched.">
        <div className="feed">
          {RULES.map((rule) => (
            <div className="row" key={rule.key}>
              <Tile icon={rule.icon} accent={rules[rule.key]} />
              <span className="grow">
                <b>{rule.label}</b>
                <small>{rule.hint}</small>
              </span>
              <Switch
                checked={rules[rule.key]}
                label={rule.label}
                onChange={(next) => setRules((value) => ({ ...value, [rule.key]: next }))}
              />
            </div>
          ))}
        </div>
      </Section>
      <Section title="Details" caption="Words, mute length, exemptions and reports.">
        <div>
          <div className="set" style={{ alignItems: "flex-start", flexDirection: "column" }}>
            <span className="grow">
              <b>Banned words</b>
              <small>One per line, up to 100 words of 32 characters ({parsedWords.length} now).</small>
            </span>
            <Textarea
              aria-label="Banned words list"
              invalid={!valid && parsedWords.length > 0}
              value={words}
              onChange={(event) => setWords(event.target.value)}
              style={{ width: "100%" }}
            />
          </div>
          <div className="set">
            <span className="grow">
              <b>Mute length</b>
              <small>For spam and mass mentions; 1 to 40320 minutes (28 days).</small>
            </span>
            <Input
              type="number"
              inputMode="numeric"
              aria-label="Mute length in minutes"
              min={MUTE.min}
              max={MUTE.max}
              invalid={muteMinutes < MUTE.min || muteMinutes > MUTE.max}
              value={muteMinutes}
              onChange={(event) => setMuteMinutes(Math.trunc(event.target.valueAsNumber) || 0)}
            />
            <span className="when">minutes</span>
          </div>
          <div className="set">
            <span className="grow">
              <b>Report channel</b>
              <small>Each removal is reported here (member, channel, rule); never the message.</small>
            </span>
            <ChannelDropdown label="Report channel" value={logChannelId} channels={automod.channels} onChange={setLogChannelId} />
          </div>
          <div className="set" style={{ alignItems: "flex-start", flexDirection: "column" }}>
            <span className="grow">
              <b>Exempt roles</b>
              <small>Members with these roles are never filtered (up to 20).</small>
            </span>
            <RoleChips label="Exempt roles" roles={automod.roles} value={exemptRoleIds} max={20} onChange={setExemptRoleIds} />
          </div>
        </div>
      </Section>
    </>
  );
}
