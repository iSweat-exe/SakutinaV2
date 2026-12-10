"use client";

import { useState, useTransition } from "react";
import { saveMessageLog, saveSuggestions, saveTempVoice, type CommunityResult } from "@/app/servers/[guildId]/manage/community/actions";
import { BTN_GHOST, BTN_PRIMARY, Field, NoticeLine, type Notice } from "@/components/shop/shop-ui";
import { Card, CardTitle } from "@/components/ui/card";
import { SettingRow } from "@/components/ui/setting-row";
import { StatCard, StatGrid } from "@/components/ui/stat-card";
import { Switch } from "@/components/ui/switch";
import { number } from "@/lib/format";
import { COMMUNITY_LIMITS, LOG_EVENTS, LOG_GROUPS, orderedEvents, type Community, type CommunityChannel, type LogEvent } from "@/lib/panel-db/community/community-schema";

/** Runs a server action in a transition and keeps its outcome as a message: each card has its own. */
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

/** A channel list: `#name` under its category; a channel the bot can no longer use is kept visible so it can be replaced. */
export function ChannelSelect({
  id,
  label,
  value,
  channels,
  voice = false,
  required = false,
  disabled,
  onChange,
  hint,
}: Readonly<{ id: string; label: string; value: string | null; channels: readonly CommunityChannel[]; voice?: boolean; required?: boolean; disabled: boolean; onChange: (id: string | null) => void; hint: string }>) {
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <select id={id} className="field" disabled={disabled} value={value ?? ""} onChange={(event) => onChange(event.target.value || null)}>
        <option value="" disabled={required}>
          No channel chosen
        </option>
        {value && !channels.some((channel) => channel.id === value) ? <option value={value}>A channel the bot can no longer use</option> : null}
        {channels.map((channel) => (
          <option key={channel.id} value={channel.id}>
            {channel.category ? `${channel.category} › ` : ""}
            {voice ? "" : "#"}
            {channel.name}
          </option>
        ))}
      </select>
    </Field>
  );
}

function SuggestionsCard({ guildId, community, onCommunity }: Readonly<{ guildId: string; community: Community; onCommunity: (community: Community) => void }>) {
  const { suggestions } = community;
  const { pending, notice, run } = useCommunityAction(onCommunity);
  const [channelId, setChannelId] = useState(suggestions.channelId);
  const save = (enabled: boolean, channel: string | null, done: string) =>
    !pending && run(() => saveSuggestions(guildId, { enabled, channelId: channel }), done, () => setChannelId(suggestions.channelId));

  return (
    <Card labelledBy="h-suggestions" className="gap-4 px-5 pt-[18px] pb-[22px]">
      <CardTitle id="h-suggestions">Suggestions</CardTitle>
      <p className="m-0 text-[13px] leading-snug text-muted">
        Members send an idea with <code>/suggestion send</code>. The bot posts it in the channel below <strong>without the author&apos;s name</strong>, with a thumbs up and a thumbs down to vote: one vote each, and none for their own idea. The bot keeps who sent it for 30 days, only to space out suggestions and trace an abuse; nobody sees it, not even here.
      </p>
      <SettingRow label={suggestions.enabled ? "Suggestions are open" : "Suggestions are closed"} description="Closed, /suggestion send answers with a private refusal.">
        <Switch label={suggestions.enabled ? "Suggestions open" : "Suggestions closed"} checked={suggestions.enabled} onChange={(next) => save(next, channelId, next ? "Suggestions are open." : "Suggestions are closed.")} />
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
        hint="Only channels the bot can read and write in are listed. The bot also needs “Add reactions” there to post the vote buttons, and “Manage messages” to enforce one vote each."
      />
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-[13px] text-muted">
          {number(suggestions.sent30d)} {suggestions.sent30d === 1 ? "suggestion" : "suggestions"} in the last 30 days
        </span>
        <NoticeLine notice={notice} />
      </div>
    </Card>
  );
}

function TempVoiceCard({ guildId, community, onCommunity }: Readonly<{ guildId: string; community: Community; onCommunity: (community: Community) => void }>) {
  const { voice } = community;
  const { pending, notice, run } = useCommunityAction(onCommunity);
  const [hub, setHub] = useState(voice.hubChannelId);
  const [template, setTemplate] = useState(voice.nameTemplate);
  const [limit, setLimit] = useState(String(voice.userLimit));
  const parsedLimit = Number(limit);
  const limitOk = limit.trim() !== "" && Number.isInteger(parsedLimit) && parsedLimit >= 0 && parsedLimit <= COMMUNITY_LIMITS.userLimitMax;
  const save = (enabled: boolean, done: string) =>
    !pending && limitOk && run(() => saveTempVoice(guildId, { enabled, hubChannelId: hub, nameTemplate: template, userLimit: parsedLimit }), done);
  const dirty = hub !== voice.hubChannelId || template.trim() !== voice.nameTemplate || parsedLimit !== voice.userLimit;

  return (
    <Card labelledBy="h-voice" className="gap-4 px-5 pt-[18px] pb-[22px]">
      <CardTitle id="h-voice">Temporary voice channels</CardTitle>
      <p className="m-0 text-[13px] leading-snug text-muted">
        A member who joins the origin channel gets a voice channel of their own, next to it, and is moved there. They can rename it and set its limit. It is deleted as soon as nobody is left in it. Each member has one at a time.
      </p>
      <SettingRow label={voice.enabled ? "Temporary channels are on" : "Temporary channels are off"} description={`${number(voice.active)} ${voice.active === 1 ? "channel exists" : "channels exist"} right now. Turning it off keeps cleaning them up.`}>
        <Switch label={voice.enabled ? "Temporary channels on" : "Temporary channels off"} checked={voice.enabled} onChange={(next) => save(next, next ? "Temporary channels are on." : "Temporary channels are off.")} />
      </SettingRow>
      {community.voiceChannels.length === 0 && !voice.hubChannelId ? (
        <p className="m-0 text-[13px] text-muted">
          No voice channel to choose from. The bot needs the “Manage Channels” and “Move Members” permissions, and to see at least one voice channel.
        </p>
      ) : null}
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr))]">
        <ChannelSelect id="voice-hub" label="Origin channel" value={hub} channels={community.voiceChannels} voice required={voice.enabled} disabled={pending} onChange={setHub} hint="The voice channel members join to get their own." />
        <Field label="Channel name" htmlFor="voice-name" hint="{user} becomes the member's name.">
          <input id="voice-name" className="field" maxLength={COMMUNITY_LIMITS.nameTemplateMax} value={template} disabled={pending} onChange={(event) => setTemplate(event.target.value)} />
        </Field>
        <Field label="Member limit" htmlFor="voice-limit" hint="0 means no limit.">
          <input id="voice-limit" className="field" type="number" min={0} max={COMMUNITY_LIMITS.userLimitMax} inputMode="numeric" value={limit} disabled={pending} onChange={(event) => setLimit(event.target.value)} />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={BTN_PRIMARY} disabled={pending || !dirty || !limitOk} onClick={() => save(voice.enabled, "Settings saved.")}>
          Save
        </button>
        <NoticeLine notice={notice ?? (limitOk ? null : { tone: "error", text: `The member limit is between 0 and ${COMMUNITY_LIMITS.userLimitMax}.` })} />
      </div>
    </Card>
  );
}

/** One group of events: a header with "All" and "None" for the group, then one checkbox per event. */
function LogGroup({
  group,
  chosen,
  disabled,
  onChange,
}: Readonly<{ group: (typeof LOG_GROUPS)[number]; chosen: ReadonlySet<LogEvent>; disabled: boolean; onChange: (next: ReadonlySet<LogEvent>) => void }>) {
  const ids = group.events.map((entry) => entry.event);
  const count = ids.filter((event) => chosen.has(event)).length;
  const set = (events: readonly LogEvent[], on: boolean) => {
    const next = new Set(chosen);

    for (const event of events) {
      if (on) next.add(event);
      else next.delete(event);
    }

    onChange(next);
  };

  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-2 rounded-xl border border-line p-3.5">
      <legend className="px-1.5 text-sm font-semibold">
        {group.label} <span className="font-normal text-muted">· {count} of {ids.length}</span>
      </legend>
      <p className="m-0 text-xs leading-snug text-muted">{group.description}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={BTN_GHOST} disabled={disabled || count === ids.length} onClick={() => set(ids, true)}>
          All
        </button>
        <button type="button" className={BTN_GHOST} disabled={disabled || count === 0} onClick={() => set(ids, false)}>
          None
        </button>
      </div>
      {group.events.map((entry) => (
        <label key={entry.event} className="flex min-h-9 cursor-pointer items-center gap-2.5 text-sm">
          <input
            type="checkbox"
            className="size-[18px] accent-[var(--color-accent)]"
            checked={chosen.has(entry.event)}
            disabled={disabled}
            onChange={(event) => set([entry.event], event.target.checked)}
          />
          {entry.label}
        </label>
      ))}
    </fieldset>
  );
}

function ServerLogCard({ guildId, community, onCommunity }: Readonly<{ guildId: string; community: Community; onCommunity: (community: Community) => void }>) {
  const { messageLog } = community;
  const { pending, notice, run } = useCommunityAction(onCommunity);
  const [channelId, setChannelId] = useState(messageLog.channelId);
  const [chosen, setChosen] = useState<ReadonlySet<LogEvent>>(() => new Set(messageLog.events));
  const saved = new Set(messageLog.events);
  const dirty = chosen.size !== saved.size || [...chosen].some((event) => !saved.has(event));
  const none = chosen.size === 0;
  const save = (change: Partial<typeof messageLog>, done: string) =>
    !pending && run(() => saveMessageLog(guildId, { ...messageLog, channelId, ...change }), done, () => setChannelId(messageLog.channelId));
  const saveEvents = () => save({ events: orderedEvents(chosen) }, `${chosen.size} of ${LOG_EVENTS.length} events are logged.`);
  const messages = chosen.has("message_delete") || chosen.has("message_edit");

  return (
    <Card labelledBy="h-log" className="gap-4 px-5 pt-[18px] pb-[22px]">
      <CardTitle id="h-log">Server log</CardTitle>
      <p className="m-0 text-[13px] leading-snug text-muted">
        Posts what happens on your server in the channel below, one message per event. Tick exactly the events you want, or everything. Nothing is saved in the database; only messages need memory.{" "}
        <strong>Messages:</strong> once on, the bot keeps the last 1,000 messages of your server, with their attachments (up to 8 MB each), in memory for 24 hours at most. It forgets them on restart, when a message is deleted, when you stop logging messages, or when a member erases their data. It cannot tell who did something.
      </p>
      <SettingRow label={messageLog.enabled ? "Server log is on" : "Server log is off"} description={messages ? "Off, nothing is kept in memory and nothing is posted." : "Off, nothing is posted."}>
        <Switch label={messageLog.enabled ? "Server log on" : "Server log off"} checked={messageLog.enabled} onChange={(next) => save({ enabled: next }, next ? "Server log is on." : "Server log is off.")} />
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
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-sm font-semibold">Events</span>
        <button type="button" className={BTN_GHOST} disabled={pending || chosen.size === LOG_EVENTS.length} onClick={() => setChosen(new Set(LOG_EVENTS))}>
          Select all
        </button>
        <button type="button" className={BTN_GHOST} disabled={pending || none} onClick={() => setChosen(new Set())}>
          Select none
        </button>
        <span className="text-[13px] text-muted">
          {chosen.size} of {LOG_EVENTS.length} selected
        </span>
      </div>
      <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr))]">
        {LOG_GROUPS.map((group) => (
          <LogGroup key={group.id} group={group} chosen={chosen} disabled={pending} onChange={setChosen} />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={BTN_PRIMARY} disabled={pending || !dirty || (none && messageLog.enabled)} onClick={saveEvents}>
          Save events
        </button>
        <NoticeLine notice={notice ?? (none && messageLog.enabled ? { tone: "error", text: "Choose at least one event, or turn the log off." } : null)} />
      </div>
    </Card>
  );
}

/** The community page: one card per tool, all sharing the data the last action returned. */
export function CommunityView({ guildId, community: initial }: Readonly<{ guildId: string; community: Community }>) {
  const [community, setCommunity] = useState(initial);
  const on = [community.suggestions.enabled, community.voice.enabled, community.messageLog.enabled].filter(Boolean).length;

  return (
    <>
      <StatGrid>
        <StatCard label="Tools on" value={`${on} of 3`} sub="Suggestions, temporary voice, server log" />
        <StatCard label="Suggestions, 30 days" value={number(community.suggestions.sent30d)} sub="Authors are never shown" />
        <StatCard label="Temporary channels" value={number(community.voice.active)} sub="Deleted when empty" />
      </StatGrid>
      <SuggestionsCard guildId={guildId} community={community} onCommunity={setCommunity} />
      <TempVoiceCard guildId={guildId} community={community} onCommunity={setCommunity} />
      <ServerLogCard guildId={guildId} community={community} onCommunity={setCommunity} />
    </>
  );
}
