"use client";

import { useState, useTransition } from "react";
import {
  saveCounting,
  saveMessageLog,
  saveSuggestions,
  saveTempVoice,
  type CommunityResult,
} from "@/app/servers/[guildId]/community/actions";
import { CountUp } from "@/components/dashboard/count-up";
import { StatTiles } from "@/components/kit/stat-tiles";
import { History, Mic, MessageSquareText, Zap } from "runeicons-react";

import { ChannelSelect } from "@/components/settings/channel-select";
import { SettingGroup, SettingRow } from "@/components/settings/setting-row";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { number } from "@/lib/format";
import {
  COMMUNITY_LIMITS,
  LOG_EVENTS,
  LOG_GROUPS,
  orderedEvents,
  type Community,
  type LogEvent,
} from "@/lib/panel-db/community/community-schema";
import { SwapLabel } from "@/components/kit/swap-label";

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
  const save = (enabled: boolean, channel: string | null, done: string) =>
    !pending &&
    run(
      () => saveSuggestions(guildId, { enabled, channelId: channel }),
      done,
      () => setChannelId(suggestions.channelId),
    );

  return (
    <div className="flex flex-col gap-3">
      <SettingGroup title="Suggestions" icon={MessageSquareText} tint="blue" description="Anonymous, one vote each">
        <SettingRow label="Accept suggestions" htmlFor="suggestions-enabled" hint="Closed: /suggestion refuses">
          <Switch
            id="suggestions-enabled"
            checked={suggestions.enabled}
            disabled={pending}
            onCheckedChange={(next) => save(next, channelId, next ? "Suggestions are open." : "Suggestions are closed.")}
          />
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
          hint="Needs Add reactions, Manage messages"
        />
      </SettingGroup>
      <p className="text-xs text-muted-foreground">
        {number(suggestions.sent30d)} in the last 30 days. <StatusLine notice={notice} />
      </p>
    </div>
  );
}

function Counting({ guildId, community, onCommunity }: Props) {
  const { counting } = community;
  const { pending, notice, run } = useCommunityAction(onCommunity);
  const [channelId, setChannelId] = useState(counting.channelId);
  const save = (enabled: boolean, channel: string | null, done: string) =>
    !pending &&
    run(
      () => saveCounting(guildId, { enabled, channelId: channel }),
      done,
      () => setChannelId(counting.channelId),
    );

  return (
    <div className="flex flex-col gap-3">
      <SettingGroup title="Infinite counter" icon={Zap} tint="violet" description="Members count 1, 2, 3… and a wrong number is deleted">
        <SettingRow label="Counter on" htmlFor="counting-enabled" hint="The first message must be 1">
          <Switch
            id="counting-enabled"
            checked={counting.enabled}
            disabled={pending}
            onCheckedChange={(next) => save(next, channelId, next ? "The counter is on." : "The counter is off.")}
          />
        </SettingRow>
        <ChannelSelect
          id="counting-channel"
          label="Counter channel"
          value={channelId}
          channels={community.textChannels}
          required={counting.enabled}
          disabled={pending}
          onChange={(next) => {
            setChannelId(next);
            save(counting.enabled, next, "Channel saved.");
          }}
          hint="Needs Read message history, Manage messages"
        />
      </SettingGroup>
      <p className="text-xs text-muted-foreground">
        <StatusLine notice={notice} />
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
  const save = (enabled: boolean, done: string) =>
    !pending &&
    limitOk &&
    run(() => saveTempVoice(guildId, { enabled, hubChannelId: hub, nameTemplate: template, userLimit: parsedLimit }), done);

  return (
    <div className="flex flex-col gap-3">
      <SettingGroup title="Temporary voice channels" icon={Mic} tint="teal" description="Own channel on join, deleted when empty">
        <SettingRow label="Temporary channels" htmlFor="voice-enabled" hint={`${number(voice.active)} active now`}>
          <Switch
            id="voice-enabled"
            checked={voice.enabled}
            disabled={pending}
            onCheckedChange={(next) => save(next, next ? "Temporary channels are on." : "Temporary channels are off.")}
          />
        </SettingRow>
        <ChannelSelect
          id="voice-hub"
          label="Origin channel"
          value={hub}
          channels={community.voiceChannels}
          required={voice.enabled}
          disabled={pending}
          onChange={setHub}
          hint="Members join it to get their own"
        />
        <SettingRow label="Channel name" htmlFor="voice-name" hint="{user} = member name">
          <Input
            id="voice-name"
            maxLength={COMMUNITY_LIMITS.nameTemplateMax}
            value={template}
            disabled={pending}
            onChange={(event) => setTemplate(event.target.value)}
          />
        </SettingRow>
        <SettingRow label="Member limit" htmlFor="voice-limit" hint="0 = no limit">
          <Input
            id="voice-limit"
            type="number"
            min={0}
            max={COMMUNITY_LIMITS.userLimitMax}
            value={limit}
            disabled={pending}
            onChange={(event) => setLimit(event.target.value)}
          />
        </SettingRow>
      </SettingGroup>
      <div className="flex items-center gap-3">
        <Button disabled={pending || !dirty || !limitOk} onClick={() => save(voice.enabled, "Settings saved.")}>
          <SwapLabel active={pending} idle="Save changes" busy="Saving…" />
        </Button>
        <StatusLine
          notice={
            notice ?? (limitOk ? null : { tone: "error", text: `The member limit is between 0 and ${COMMUNITY_LIMITS.userLimitMax}.` })
          }
        />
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
  const save = (change: Partial<typeof messageLog>, done: string) =>
    !pending &&
    run(
      () => saveMessageLog(guildId, { ...messageLog, channelId, ...change }),
      done,
      () => setChannelId(messageLog.channelId),
    );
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
      <SettingGroup
        title="Server log"
        icon={History}
        tint="violet"
        description="One message per event · messages kept in memory 24 h, never in the database"
      >
        <SettingRow label="Server log" htmlFor="log-enabled" hint={messages ? "Off: nothing kept or posted" : "Off: nothing posted"}>
          <Switch
            id="log-enabled"
            checked={messageLog.enabled}
            disabled={pending}
            onCheckedChange={(next) => save({ enabled: next }, next ? "Server log is on." : "Server log is off.")}
          />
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
          hint="Staff-only channel"
        />
      </SettingGroup>
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-sm font-medium">Events</span>
        <Button
          size="sm"
          variant="outline"
          disabled={pending || chosen.size === LOG_EVENTS.length}
          onClick={() => setChosen(new Set(LOG_EVENTS))}
        >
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
          <SettingGroup key={group.id} title={`${group.label} · ${count}/${ids.length}`} icon={History} tint="violet">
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
                <Switch
                  id={`log-${entry.event}`}
                  checked={chosen.has(entry.event)}
                  disabled={pending}
                  onCheckedChange={(on) => set([entry.event], on)}
                />
              </SettingRow>
            ))}
          </SettingGroup>
        );
      })}
      <div className="flex items-center gap-3">
        <Button
          disabled={pending || !dirty || (none && messageLog.enabled)}
          onClick={() => save({ events: orderedEvents(chosen) }, `${chosen.size} of ${LOG_EVENTS.length} events are logged.`)}
        >
          <SwapLabel active={pending} idle="Save events" busy="Saving…" />
        </Button>
        <StatusLine
          notice={
            notice ?? (none && messageLog.enabled ? { tone: "error", text: "Choose at least one event, or turn the log off." } : null)
          }
        />
      </div>
    </div>
  );
}

export function CommunityView({ guildId, community: initial }: Readonly<{ guildId: string; community: Community }>) {
  const [community, setCommunity] = useState(initial);
  const on = [community.suggestions.enabled, community.voice.enabled, community.messageLog.enabled, community.counting.enabled].filter(
    Boolean,
  ).length;

  return (
    <>
      <StatTiles
        tiles={[
          { icon: Zap, tint: "violet", label: "Tools on", value: <CountUp value={on} />, note: "of 4" },
          {
            icon: MessageSquareText,
            tint: "blue",
            label: "Suggestions",
            value: <CountUp value={community.suggestions.sent30d} />,
            note: "last 30 days",
          },
          { icon: Mic, tint: "teal", label: "Temporary channels", value: <CountUp value={community.voice.active} />, note: "live now" },
        ]}
      />
      <Tabs defaultValue="suggestions" className="flex flex-col gap-4">
        <TabsList>
          <TabsTrigger value="suggestions">
            <MessageSquareText size={14} /> Suggestions
          </TabsTrigger>
          <TabsTrigger value="voice">
            <Mic size={14} /> Temp voice
          </TabsTrigger>
          <TabsTrigger value="log">
            <History size={14} /> Server log
          </TabsTrigger>
          <TabsTrigger value="counting">
            <Zap size={14} /> Counter
          </TabsTrigger>
        </TabsList>
        <TabsContent value="suggestions">
          <Suggestions guildId={guildId} community={community} onCommunity={setCommunity} />
        </TabsContent>
        <TabsContent value="voice">
          <TempVoice guildId={guildId} community={community} onCommunity={setCommunity} />
        </TabsContent>
        <TabsContent value="counting">
          <Counting guildId={guildId} community={community} onCommunity={setCommunity} />
        </TabsContent>
        <TabsContent value="log">
          <ServerLog guildId={guildId} community={community} onCommunity={setCommunity} />
        </TabsContent>
      </Tabs>
    </>
  );
}
