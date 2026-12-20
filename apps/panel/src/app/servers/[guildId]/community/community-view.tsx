"use client";

import { useMemo, useState } from "react";
import {
  saveCounting,
  saveMessageLog,
  saveSuggestions,
  saveTempVoice,
  type CommunityResult,
} from "@/app/servers/[guildId]/community/actions";
import type { Community } from "@/lib/panel-db/community/community-schema";
import { COMMUNITY_LIMITS, LOG_EVENTS, LOG_GROUPS, orderedEvents, type LogEvent } from "@/lib/panel-db/community/community-schema";
import { number } from "@/lib/format";
import {
  Button,
  ChannelDropdown,
  Icon,
  Input,
  KpiStrip,
  PageHeader,
  SaveStatus,
  Switch,
  Tag,
  useAutoSave,
  type IconName,
  type SaveState,
} from "@/v2";

type ToolId = "suggestions" | "voice" | "log" | "counting";

const TOOLS: ReadonlyArray<Readonly<{ id: ToolId; name: string; icon: IconName; description: string }>> = [
  { id: "suggestions", name: "Suggestions", icon: "message", description: "Anonymous, one vote each" },
  { id: "voice", name: "Temporary voice", icon: "mic", description: "Own channel on join, deleted when empty" },
  { id: "log", name: "Server log", icon: "clock", description: "One message per event, in a staff channel" },
  { id: "counting", name: "Infinite counter", icon: "sparkle", description: "Members count 1, 2, 3… and a wrong number is deleted" },
];

type Channelled = Readonly<{ enabled: boolean; channelId: string | null }>;
type Voice = Readonly<{ enabled: boolean; hubChannelId: string | null; nameTemplate: string; userLimit: string }>;
type Log = Readonly<{ enabled: boolean; channelId: string | null; events: ReadonlyArray<LogEvent> }>;

/** The last valid value of a tool is the one sent: nothing the database would refuse leaves the page. */
function useToolSave<T>(value: T, valid: boolean, send: (value: T) => Promise<CommunityResult<Community>>, label: string): SaveState {
  const [sent, setSent] = useState(value);
  if (valid && sent !== value) setSent(value);
  return useAutoSave(
    sent,
    async (next) => {
      const result = await send(next);
      if (!result.ok) throw new Error(result.message);
    },
    { label },
  );
}

const worst = (...states: SaveState[]): SaveState =>
  states.includes("error") ? "error" : states.includes("saving") ? "saving" : states.includes("saved") ? "saved" : "idle";

/** Master list on the left, the picked tool's settings on the right. Every change autosaves. */
export function CommunityView({ guildId, serverName, community }: Readonly<{ guildId: string; serverName: string; community: Community }>) {
  const [tool, setTool] = useState<ToolId>("suggestions");
  const [suggestions, setSuggestions] = useState<Channelled>({
    enabled: community.suggestions.enabled,
    channelId: community.suggestions.channelId,
  });
  const [counting, setCounting] = useState<Channelled>({ enabled: community.counting.enabled, channelId: community.counting.channelId });
  const [voice, setVoice] = useState<Voice>({
    enabled: community.voice.enabled,
    hubChannelId: community.voice.hubChannelId,
    nameTemplate: community.voice.nameTemplate,
    userLimit: String(community.voice.userLimit),
  });
  const [log, setLog] = useState<Log>({
    enabled: community.messageLog.enabled,
    channelId: community.messageLog.channelId,
    events: community.messageLog.events,
  });

  const limit = Number(voice.userLimit);
  const limitOk = voice.userLimit.trim() !== "" && Number.isInteger(limit) && limit >= 0 && limit <= COMMUNITY_LIMITS.userLimitMax;
  const templateOk = voice.nameTemplate.trim() !== "";
  const voiceValid = limitOk && templateOk && (!voice.enabled || voice.hubChannelId !== null);
  const logValid = log.events.length > 0 && (!log.enabled || log.channelId !== null);

  const s1 = useToolSave(
    suggestions,
    !suggestions.enabled || suggestions.channelId !== null,
    (v) => saveSuggestions(guildId, v),
    "suggestions",
  );
  const s2 = useToolSave(counting, !counting.enabled || counting.channelId !== null, (v) => saveCounting(guildId, v), "the counter");
  const s3 = useToolSave(
    voice,
    voiceValid,
    (v) =>
      saveTempVoice(guildId, {
        enabled: v.enabled,
        hubChannelId: v.hubChannelId,
        nameTemplate: v.nameTemplate.trim(),
        userLimit: Number(v.userLimit),
      }),
    "temporary voice",
  );
  const s4 = useToolSave(
    log,
    logValid,
    (v) => saveMessageLog(guildId, { enabled: v.enabled, channelId: v.channelId, events: orderedEvents(v.events) }),
    "the server log",
  );

  const on: Record<ToolId, boolean> = {
    suggestions: suggestions.enabled,
    voice: voice.enabled,
    log: log.enabled,
    counting: counting.enabled,
  };
  const count = Object.values(on).filter(Boolean).length;
  const channelOf = (id: string | null, list: Community["textChannels"]) => list.find((c) => c.id === id)?.name;
  const current = TOOLS.find((t) => t.id === tool) ?? TOOLS[0];

  return (
    <div className="pg-community">
      <PageHeader title="Community tools" description={`${serverName} · Small features that keep a server lively`}>
        <SaveStatus state={worst(s1, s2, s3, s4)} />
      </PageHeader>
      <KpiStrip
        items={[
          { label: "Tools on", value: `${count}`, context: `of ${TOOLS.length} available` },
          { label: "Suggestions", value: number(community.suggestions.sent30d), context: "last 30 days" },
          { label: "Temporary channels", value: number(community.voice.active), context: "live now" },
        ]}
      />
      <div className="cols2">
        <section className="col colA" aria-label="Tools">
          <div className="sh">
            <div>
              <h2 className="t">Tools</h2>
              <p>Pick one to set it up.</p>
            </div>
          </div>
          <div className="feed">
            {TOOLS.map((item) => {
              const channel =
                item.id === "voice"
                  ? channelOf(voice.hubChannelId, community.voiceChannels)
                  : channelOf(
                      item.id === "log" ? log.channelId : item.id === "counting" ? counting.channelId : suggestions.channelId,
                      community.textChannels,
                    );
              return (
                <button
                  key={item.id}
                  type="button"
                  className="row sel-row"
                  aria-pressed={tool === item.id}
                  onClick={() => setTool(item.id)}
                >
                  <span className={on[item.id] ? "tile ac" : "tile"}>
                    <Icon name={item.icon} />
                  </span>
                  <span className="grow">
                    <b>{item.name}</b>
                    <small>{on[item.id] && channel ? `#${channel}` : item.description}</small>
                  </span>
                  <Tag tone={on[item.id] ? "ac" : undefined}>{on[item.id] ? "On" : "Off"}</Tag>
                  <Icon name="right" />
                </button>
              );
            })}
          </div>
        </section>
        <section className="col colB" aria-label="Tool settings">
          <div className="tdet">
            <div className="th">
              <span className="tile ac">
                <Icon name={current.icon} />
              </span>
              <span className="grow">
                <b>{current.name}</b>
                <small>{on[tool] ? "On" : "Off"}</small>
              </span>
              <Switch
                checked={on[tool]}
                label={`${current.name} on or off`}
                onChange={(next) => {
                  if (tool === "suggestions") setSuggestions({ ...suggestions, enabled: next });
                  else if (tool === "counting") setCounting({ ...counting, enabled: next });
                  else if (tool === "voice") setVoice({ ...voice, enabled: next });
                  else setLog({ ...log, enabled: next });
                }}
              />
            </div>
            <div className="body" key={tool}>
              {tool === "suggestions" && (
                <>
                  <Channel
                    label="Suggestions channel"
                    hint="Needs Add reactions, Manage messages."
                    value={suggestions.channelId}
                    list={community.textChannels}
                    required={suggestions.enabled}
                    onChange={(channelId) => setSuggestions({ ...suggestions, channelId })}
                  />
                  <p className="note">
                    {number(community.suggestions.sent30d)} sent in the last 30 days. When closed, /suggestion refuses.
                  </p>
                </>
              )}
              {tool === "counting" && (
                <>
                  <Channel
                    label="Counter channel"
                    hint="Needs Read message history, Manage messages."
                    value={counting.channelId}
                    list={community.textChannels}
                    required={counting.enabled}
                    onChange={(channelId) => setCounting({ ...counting, channelId })}
                  />
                  <p className="note">The first message must be 1.</p>
                </>
              )}
              {tool === "voice" && (
                <>
                  <Channel
                    label="Origin channel"
                    hint="Members join it to get their own."
                    value={voice.hubChannelId}
                    list={community.voiceChannels}
                    required={voice.enabled}
                    onChange={(hubChannelId) => setVoice({ ...voice, hubChannelId })}
                  />
                  <div className="fld2">
                    <div className="lr">
                      <span className="lb">Channel name</span>
                      <span className="hn">{"{user}"} = member name</span>
                    </div>
                    <Input
                      aria-label="Channel name"
                      maxLength={COMMUNITY_LIMITS.nameTemplateMax}
                      invalid={!templateOk}
                      value={voice.nameTemplate}
                      onChange={(e) => setVoice({ ...voice, nameTemplate: e.target.value })}
                    />
                  </div>
                  <div className="fld2">
                    <div className="lr">
                      <span className="lb">Member limit</span>
                      <span className="hn">0 = no limit · {number(community.voice.active)} active now</span>
                    </div>
                    <Input
                      aria-label="Member limit"
                      type="number"
                      min={0}
                      max={COMMUNITY_LIMITS.userLimitMax}
                      invalid={!limitOk}
                      value={voice.userLimit}
                      onChange={(e) => setVoice({ ...voice, userLimit: e.target.value })}
                    />
                    {!limitOk && (
                      <span className="ferr" role="alert">
                        The member limit is between 0 and {COMMUNITY_LIMITS.userLimitMax}.
                      </span>
                    )}
                  </div>
                </>
              )}
              {tool === "log" && <LogSettings log={log} onChange={setLog} channels={community.textChannels} />}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function Channel({
  label,
  hint,
  value,
  list,
  required,
  onChange,
}: Readonly<{
  label: string;
  hint: string;
  value: string | null;
  list: Community["textChannels"];
  required: boolean;
  onChange: (id: string | null) => void;
}>) {
  const missing = required && value === null;
  return (
    <div className="fld2">
      <div className="lr">
        <span className="lb">Channel</span>
        <span className="hn">{hint}</span>
      </div>
      <ChannelDropdown label={label} value={value} channels={list} invalid={missing} onChange={onChange} />
      {missing && (
        <span className="ferr" role="alert">
          Choose a channel before turning this on.
        </span>
      )}
    </div>
  );
}

function LogSettings({
  log,
  onChange,
  channels,
}: Readonly<{ log: Log; onChange: (log: Log) => void; channels: Community["textChannels"] }>) {
  const chosen = useMemo(() => new Set(log.events), [log.events]);
  const set = (events: readonly LogEvent[], on: boolean) => {
    const next = new Set(chosen);
    for (const event of events) {
      if (on) next.add(event);
      else next.delete(event);
    }
    onChange({ ...log, events: orderedEvents(next) });
  };
  return (
    <>
      <Channel
        label="Log channel"
        hint="Staff-only channel."
        value={log.channelId}
        list={channels}
        required={log.enabled}
        onChange={(channelId) => onChange({ ...log, channelId })}
      />
      <div className="lr">
        <span className="lb">Events</span>
        <span className="hn">
          {chosen.size} of {LOG_EVENTS.length} logged
        </span>
      </div>
      {chosen.size === 0 && (
        <span className="ferr" role="alert">
          Choose at least one event.
        </span>
      )}
      {LOG_GROUPS.map((group) => {
        const ids = group.events.map((entry) => entry.event);
        const all = ids.every((event) => chosen.has(event));
        return (
          <div className="lgrp" key={group.id}>
            <div className="lgh">
              <b>{group.label}</b>
              <Button variant="quiet" onClick={() => set(ids, !all)}>
                {all ? "None" : "All"}
              </Button>
            </div>
            {group.events.map((entry) => (
              <div className="set" key={entry.event}>
                <span className="grow">{entry.label}</span>
                <Switch checked={chosen.has(entry.event)} label={entry.label} onChange={(on) => set([entry.event], on)} />
              </div>
            ))}
          </div>
        );
      })}
    </>
  );
}
