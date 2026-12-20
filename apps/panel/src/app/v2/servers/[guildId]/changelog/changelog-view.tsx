"use client";

import { useMemo, useState } from "react";
import { saveChangelog } from "@/app/servers/[guildId]/changelog/actions";
import type { Changelog } from "@/lib/panel-db/changelog/changelog-schema";
import { ChannelDropdown, PageHeader, SaveStatus, Section, Switch, useAutoSave } from "@/v2";
import { Releases } from "@/v2/releases";

/** Whether the bot announces each new version, and where (autosaved); under it, every release note with its announcement state. */
export function ChangelogView({ guildId, serverName, changelog }: Readonly<{ guildId: string; serverName: string; changelog: Changelog }>) {
  const [enabled, setEnabled] = useState(changelog.enabled);
  const [channelId, setChannelId] = useState(changelog.channelId);
  const draft = useMemo(() => ({ enabled, channelId }), [enabled, channelId]);
  const missing = enabled && channelId === null;
  // While no channel is chosen the last complete version is kept, so nothing the database would refuse is ever sent.
  const [sent, setSent] = useState(draft);
  if (!missing && sent !== draft) setSent(draft);

  const state = useAutoSave(
    sent,
    async (value) => {
      const result = await saveChangelog(guildId, value);
      if (!result.ok) throw new Error(result.message);
    },
    { label: "announcement" },
  );

  return (
    <>
      <PageHeader title="Changelog" description={`${serverName} · What changed in the bot and the panel`}>
        <span className="tag">{changelog.page === 1 && changelog.items[0] ? `v${changelog.items[0].version}` : "Releases"}</span>
        <SaveStatus state={state} />
      </PageHeader>
      <Section title="Announcement" caption="Each version is posted once, within 5 minutes of its release.">
        <div>
          <div className="set">
            <span className="grow">
              <b>Post new versions</b>
              <small>The bot announces each release in a channel.</small>
            </span>
            <Switch checked={enabled} label="Post new versions" onChange={setEnabled} />
          </div>
          <div className="set">
            <span className="grow">
              <b>Channel</b>
              <small>{missing ? "Choose a channel before turning the announcement on." : "Where notes are posted."}</small>
            </span>
            <ChannelDropdown
              label="Announcement channel"
              value={channelId}
              channels={changelog.textChannels}
              invalid={missing}
              onChange={setChannelId}
            />
          </div>
        </div>
      </Section>
      <Releases data={changelog} base={`/v2/servers/${guildId}/changelog`} showPosted />
    </>
  );
}
