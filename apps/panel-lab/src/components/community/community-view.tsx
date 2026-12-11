"use client";

import { useState, useTransition } from "react";
import { saveMessageLog, saveSuggestions, saveTempVoice, type CommunityResult } from "@/app/servers/[guildId]/community/actions";
import { StatStrip } from "@/components/dashboard/stat-strip";
import { ChannelSelect } from "@/components/settings/channel-select";
import { SettingGroup, SettingRow } from "@/components/settings/setting-row";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { number } from "@/lib/format";
import { COMMUNITY_LIMITS, LOG_EVENTS, LOG_GROUPS, orderedEvents, type Community, type LogEvent } from "@/lib/panel-db/community/community-schema";

type Notice = { tone: "ok" | "error"; text: string };

/** Runs a server action in a transition and keeps its outcome as a message: each tool has its own. */
function useCommunityAction(onCommunity: (community: Community) => void) {
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<Notice | null>(null);

  function run(action: () => Promise<CommunityResult<Community>>, done: string, onFail?: () => void) {
    setNotice(null);
    start(async () => {
      const result = await action();

      if (result.ok) {
        onCommunity(result.data);
        setNotice({ tone: "ok", text: done });
      } else {
        setNotice({ tone: "error", text: result.message });
        onFail?.();
      }
    });
  }

  return { pending, notice, run };
}

const StatusLine = ({ notice }: Readonly<{ notice: Notice | null }>) => (
  <span role="status" className={`text-sm ${notice?.tone === "error" ? "text-danger" : "text-muted-foreground"}`}>
    {notice?.text ?? ""}
  </span>
);

type Props = Readonly<{ guildId: string; community: Community; onCommunity: (community: Community) => void }>;

function Suggestions({ guildId, community, onCommunity }: Props) {
  const { suggestions } = community;
  const { pending, notice, run } = useCommunityAction(onCommunity);
  const [channelId, setChannelId] = useState(suggestions.channelId);
  const save = (enabled: boolean, channel: string | null, done: string) => !pending && run(() => saveSuggestions(guildId, { enabled, channelId: channel }), done, () => setChannelId(suggestions.channelId));

  return (
    <div className="flex flex-col gap-3">
      <SettingGroup title="Suggestions" description="Members send an idea with /suggestion send. The bot posts it without the author's name, with a thumbs up and down to vote: one vote each, none for their own idea. The bot keeps who sent it for 30 days, only to space out suggestions and trace an abuse; nobody sees it, not even here.">
        <SettingRow label="Accept suggestions" htmlFor="suggestions-enabled" hint="Closed, /suggestion send answers with a private refusal.">
          <Switch id="suggestions-enabled" checked={suggestions.enabled} disabled={pending} onCheckedChange={(next) => save(next, channelId, next ? "Suggestions are open." : "Suggestions are closed.")} />
        </SettingRow>
        <ChannelSelect
          id="suggestions-channel"
          label="Suggestions channel"
          value={channelId}
          channels={community.textChannels}
          required={suggestions.enabled}
          disabled={pending}
          onChange={(next) => {
            setChannelId(next);
            save(suggestions.enabled, next, "Channel saved.");
          }}
          hint="The bot needs “Add reactions” there to post the vote buttons, and “Manage messages” to enforce one vote each."
        />
      </SettingGroup>
      <p className="text-sm text-muted-foreground">
        {number(suggestions.sent30d)} {suggestions.sent30d === 1 ? "suggestion" : "suggestions"} in the last 30 days. <StatusLine notice={notice} />
      </p>
    </div>
  );
}

function TempVoice({ guildId, community, onCommunity }: Props) {
  const { voice } = community;
  const { pending, notice, run } = useCommunityAction(onCommunity);
  const [hub, setHub] = useState(voice.hubChannelId);
  const [template, setTemplate] = useState(voice.nameTemplate);
  const [limit, setLimit] = useState(String(voice.userLimit));
  const parsedLimit = Number(limit);
  const limitOk = limit.trim() !== "" && Number.isInteger(parsedLimit) && parsedLimit >= 0 && parsedLimit <= COMMUNITY_LIMITS.userLimitMax;
  const dirty = hub !== voice.hubChannelId || template.trim() !== voice.nameTemplate || parsedLimit !== voice.userLimit;
  const save = (enabled: boolean, done: string) => !pending && limitOk && run(() => saveTempVoice(guildId, { enabled, hubChannelId: hub, nameTemplate: template, userLimit: parsedLimit }), done);

  return (
    <div className="flex flex-col gap-3">
      <SettingGroup title="Temporary voice channels" description="A member who joins the origin channel gets a voice channel of their own, next to it, and is moved there. They can rename it and set its limit. It is deleted as soon as nobody is left in it. Each member has one at a time.">
        <SettingRow label="Temporary channels" htmlFor="voice-enabled" hint={`${number(voice.active)} ${voice.active === 1 ? "channel exists" : "channels exist"} right now. Turning it off keeps cleaning them up.`}>
          <Switch id="voice-enabled" checked={voice.enabled} disabled={pending} onCheckedChange={(next) => save(next, next ? "Temporary channels are on." : "Temporary channels are off.")} />
        </SettingRow>
        <ChannelSelect id="voice-hub" label="Origin channel" value={hub} channels={community.voiceChannels} required={voice.enabled} disabled={pending} onChange={setHub} hint={community.voiceChannels.length === 0 && !voice.hubChannelId ? "No voice channel to choose from: the bot needs “Manage Channels” and “Move Members”, and must see one." : "The voice channel members join to get their own."} />
        <SettingRow label="Channel name" htmlFor="voice-name" hint="{user} becomes the member's name.">
          <Input id="voice-name" maxLength={COMMUNITY_LIMITS.nameTemplateMax} value={template} disabled={pending} onChange={(event) => setTemplate(event.target.value)} />
        </SettingRow>
        <SettingRow label="Member limit" htmlFor="voice-limit" hint="0 means no limit.">
          <Input id="voice-limit" type="number" min={0} max={COMMUNITY_LIMITS.userLimitMax} value={limit} disabled={pending} onChange={(event) => setLimit(event.target.value)} />
        </SettingRow>
      </SettingGroup>
      <div className="flex items-center gap-3">
        <Button disabled={pending || !dirty || !limitOk} onClick={() => save(voice.enabled, "Settings saved.")}>
          {pending ? "Saving…" : "Save changes"}
        </Button>
        <StatusLine notice={notice ?? (limitOk ? null : { tone: "error", text: `The member limit is between 0 and ${COMMUNITY_LIMITS.userLimitMax}.` })} />
      </div>
    </div>
  );
}

function ServerLog({ guildId, community, onCommunity }: Props) {
  const { messageLog } = community;
  const { pending, notice, run } = useCommunityAction(onCommunity);
  const [channelId, setChannelId] = useState(messageLog.channelId);
  const [chosen, setChosen] = useState<ReadonlySet<LogEvent>>(() => new Set(messageLog.events));
  const saved = new Set(messageLog.events);
  const dirty = chosen.size !== saved.size || [...chosen].some((event) => !saved.has(event));
  const none = chosen.size === 0;
  const save = (change: Partial<typeof messageLog>, done: string) => !pending && run(() => saveMessageLog(guildId, { ...messageLog, channelId, ...change }), done, () => setChannelId(messageLog.channelId));
  const messages = chosen.has("message_delete") || chosen.has("message_edit");

  function set(events: readonly LogEvent[], on: boolean) {
    const next = new Set(chosen);

    for (const event of events) {
      if (on) next.add(event);
      else next.delete(event);
    }

    setChosen(next);
  }

  return (
    <div className="flex flex-col gap-3">
      <SettingGroup title="Server log" description="Posts what happens on your server in the channel below, one message per event. Nothing is saved in the database. Messages: once on, the bot keeps the last 1,000 messages in memory for 24 hours at most, and forgets them on restart, when a message is deleted, when you stop logging messages, or when a member erases their data.">
        <SettingRow label="Server log" htmlFor="log-enabled" hint={messages ? "Off, nothing is kept in memory and nothing is posted." : "Off, nothing is posted."}>
          <Switch id="log-enabled" checked={messageLog.enabled} disabled={pending} onCheckedChange={(next) => save({ enabled: next }, next ? "Server log is on." : "Server log is off.")} />
        </SettingRow>
        <ChannelSelect
          id="log-channel"
          label="Log channel"
          value={channelId}
          channels={community.textChannels}
          required={messageLog.enabled}
          disabled={pending}
          onChange={(next) => {
            setChannelId(next);
            save({ channelId: next }, "Channel saved.");
          }}
          hint="Choose a channel only your staff can read: it shows what members wrote. Events in this channel are never logged."
        />
      </SettingGroup>
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-sm font-medium">Events</span>
        <Button size="sm" variant="outline" disabled={pending || chosen.size === LOG_EVENTS.length} onClick={() => setChosen(new Set(LOG_EVENTS))}>
          Select all
        </Button>
        <Button size="sm" variant="outline" disabled={pending || none} onClick={() => setChosen(new Set())}>
          Select none
        </Button>
        <span className="text-sm text-muted-foreground">
          {chosen.size} of {LOG_EVENTS.length} selected
        </span>
      </div>
      {LOG_GROUPS.map((group) => {
        const ids = group.events.map((entry) => entry.event);
        const count = ids.filter((event) => chosen.has(event)).length;

        return (
          <SettingGroup key={group.id} title={`${group.label} · ${count} of ${ids.length}`} description={group.description}>
            <div className="flex gap-2 px-5 py-3">
              <Button size="sm" variant="outline" disabled={pending || count === ids.length} onClick={() => set(ids, true)}>
                All
              </Button>
              <Button size="sm" variant="outline" disabled={pending || count === 0} onClick={() => set(ids, false)}>
                None
              </Button>
            </div>
            {group.events.map((entry) => (
              <SettingRow key={entry.event} label={entry.label} htmlFor={`log-${entry.event}`} hint="">
                <Switch id={`log-${entry.event}`} checked={chosen.has(entry.event)} disabled={pending} onCheckedChange={(on) => set([entry.event], on)} />
              </SettingRow>
            ))}
          </SettingGroup>
        );
      })}
      <div className="flex items-center gap-3">
        <Button disabled={pending || !dirty || (none && messageLog.enabled)} onClick={() => save({ events: orderedEvents(chosen) }, `${chosen.size} of ${LOG_EVENTS.length} events are logged.`)}>
          {pending ? "Saving…" : "Save events"}
        </Button>
        <StatusLine notice={notice ?? (none && messageLog.enabled ? { tone: "error", text: "Choose at least one event, or turn the log off." } : null)} />
      </div>
    </div>
  );
}

export function CommunityView({ guildId, community: initial }: Readonly<{ guildId: string; community: Community }>) {
  const [community, setCommunity] = useState(initial);
  const on = [community.suggestions.enabled, community.voice.enabled, community.messageLog.enabled].filter(Boolean).length;

  return (
    <>
      <StatStrip
        stats={[
          { label: "Tools on", value: on, note: "of 3: suggestions, temporary voice, server log" },
          { label: "Suggestions, 30 days", value: community.suggestions.sent30d, note: "Authors are never shown" },
          { label: "Temporary channels", value: community.voice.active, note: "Deleted when empty" },
        ]}
      />
      <Tabs defaultValue="suggestions" className="flex flex-col gap-4">
        <TabsList>
          <TabsTrigger value="suggestions">Suggestions</TabsTrigger>
          <TabsTrigger value="voice">Temporary voice</TabsTrigger>
          <TabsTrigger value="log">Server log</TabsTrigger>
        </TabsList>
        <TabsContent value="suggestions">
          <Suggestions guildId={guildId} community={community} onCommunity={setCommunity} />
        </TabsContent>
        <TabsContent value="voice">
          <TempVoice guildId={guildId} community={community} onCommunity={setCommunity} />
        </TabsContent>
        <TabsContent value="log">
          <ServerLog guildId={guildId} community={community} onCommunity={setCommunity} />
        </TabsContent>
      </Tabs>
    </>
  );
}
