"use client";

import { useState } from "react";
import { saveRandomEvents } from "@/app/servers/[guildId]/events/actions";
import { number } from "@/lib/format";
import {
  EVENT_INFO,
  EVENT_KINDS,
  EVENT_LIMITS,
  describeInterval,
  orderedKinds,
  type EventKind,
  type RandomEvents,
} from "@/lib/panel-db/events/events-schema";
import { ChannelDropdown, Icon, Input, KpiStrip, PageHeader, SaveStatus, Switch, useAutoSave, type IconName } from "@/v2";

const ICONS: Record<EventKind, IconName> = {
  money_drop: "coins",
  xp_drop: "sparkle",
  math: "hash",
  hangman: "message",
  unscramble: "pen",
  riddle: "search",
  typing: "term",
  flag: "target",
  react: "bolt",
  quiz: "sel",
  sequence: "flow",
};

/** A whole number typed in a field, or `null` when it is empty, not whole or outside `min`..`max`. */
function parsed(text: string, min: number, max: number): number | null {
  const value = Number(text);
  return text.trim() !== "" && Number.isInteger(value) && value >= min && value <= max ? value : null;
}

type Form = Readonly<{
  enabled: boolean;
  channelId: string | null;
  interval: string;
  money: string;
  xp: string;
  kinds: ReadonlyArray<EventKind>;
}>;

/** When and where events post, what they pay, which kinds are drawn. Every change autosaves. */
export function EventsView({ guildId, serverName, events }: Readonly<{ guildId: string; serverName: string; events: RandomEvents }>) {
  const [form, setForm] = useState<Form>({
    enabled: events.enabled,
    channelId: events.channelId,
    interval: String(events.intervalMinutes),
    money: String(events.moneyReward),
    xp: String(events.xpReward),
    kinds: orderedKinds(events.kinds),
  });
  const patch = (change: Partial<Form>) => setForm((value) => ({ ...value, ...change }));

  const interval = parsed(form.interval, EVENT_LIMITS.intervalMin, EVENT_LIMITS.intervalMax);
  const money = parsed(form.money, EVENT_LIMITS.moneyMin, EVENT_LIMITS.moneyMax);
  const xp = parsed(form.xp, EVENT_LIMITS.xpMin, EVENT_LIMITS.xpMax);
  const missingChannel = form.enabled && form.channelId === null;
  const noKind = form.kinds.length === 0;
  const valid = interval !== null && money !== null && xp !== null && !missingChannel && !noKind;

  // While something is wrong the last complete version is kept, so nothing the database would refuse is ever sent.
  const [sent, setSent] = useState(form);
  if (valid && sent !== form) setSent(form);

  const state = useAutoSave(
    sent,
    async (value) => {
      const result = await saveRandomEvents(guildId, {
        enabled: value.enabled,
        channelId: value.channelId,
        intervalMinutes: Number(value.interval),
        kinds: [...value.kinds],
        moneyReward: Number(value.money),
        xpReward: Number(value.xp),
      });
      if (!result.ok) throw new Error(result.message);
    },
    { label: "random events" },
  );

  const chosen = new Set(form.kinds);
  const setKinds = (next: Iterable<EventKind>) => patch({ kinds: orderedKinds(next) });
  const toggleKind = (kind: EventKind) => {
    const next = new Set(chosen);
    if (next.has(kind)) next.delete(kind);
    else next.add(kind);
    setKinds(next);
  };
  const allOn = chosen.size === EVENT_KINDS.length;
  const minutes = interval ?? events.intervalMinutes;
  const lo = Math.round(minutes * 0.75);
  const hi = Math.round(minutes * 1.25);

  return (
    <div className="pg-events">
      <PageHeader title="Random events" description={`${serverName} · Small games posted in a channel while members chat`}>
        <span className="rvsw">
          {form.enabled ? "Posting" : "Paused"}
          <Switch checked={form.enabled} label="Post random events" onChange={(enabled) => patch({ enabled })} />
        </span>
        <SaveStatus state={state} />
      </PageHeader>
      <KpiStrip
        items={[
          { label: "Status", value: form.enabled ? "On" : "Off", context: form.enabled ? "posting" : "nothing is posted" },
          { label: "Delay", value: `${minutes} min`, context: describeInterval(minutes) },
          { label: "Members with XP", value: number(events.xpMembers), context: "see theirs with /me xp" },
        ]}
      />
      <section className={form.enabled ? "rvsch" : "rvsch dim"} aria-label="Schedule">
        <div className="sh">
          <div>
            <h2 className="t">Schedule</h2>
            <p>One event at a time, in one channel.</p>
          </div>
        </div>
        <div className="ecrow">
          <span className="grow">
            <b>Events channel</b>
            <small>{missingChannel ? "Choose a channel before turning events on." : "Where events are posted"}</small>
          </span>
          <div className="rvch">
            <ChannelDropdown
              label="Events channel"
              value={form.channelId}
              channels={events.textChannels}
              invalid={missingChannel}
              onChange={(channelId) => patch({ channelId })}
            />
          </div>
        </div>
        <Row
          title="Delay"
          hint={`${EVENT_LIMITS.intervalMin} to ${number(EVENT_LIMITS.intervalMax)}, ±25% · about every ${lo}–${hi} min`}
          unit="min"
          label="Delay in minutes"
          value={form.interval}
          invalid={interval === null}
          min={EVENT_LIMITS.intervalMin}
          max={EVENT_LIMITS.intervalMax}
          onChange={(value) => patch({ interval: value })}
        />
        <Row
          title="Coins per win"
          hint={`${number(EVENT_LIMITS.moneyMin)} to ${number(EVENT_LIMITS.moneyMax)}`}
          unit="coins"
          label="Coins per win"
          value={form.money}
          invalid={money === null}
          min={EVENT_LIMITS.moneyMin}
          max={EVENT_LIMITS.moneyMax}
          onChange={(value) => patch({ money: value })}
        />
        <Row
          title="XP per win"
          hint={`${EVENT_LIMITS.xpMin} to ${EVENT_LIMITS.xpMax}`}
          unit="XP"
          label="XP per win"
          value={form.xp}
          invalid={xp === null}
          min={EVENT_LIMITS.xpMin}
          max={EVENT_LIMITS.xpMax}
          onChange={(value) => patch({ xp: value })}
        />
      </section>
      <section aria-label="Kinds">
        <div className="sh">
          <div>
            <h2 className="t">Kinds</h2>
            <p>
              {chosen.size} of {EVENT_KINDS.length} on · One is picked at random each time
            </p>
          </div>
          <button type="button" className="rvbulk" onClick={() => setKinds(allOn ? [] : EVENT_KINDS)}>
            {allOn ? "Turn all off" : "Turn all on"}
          </button>
        </div>
        <div className="rvk">
          {EVENT_KINDS.map((kind) => {
            const on = chosen.has(kind);
            return (
              <div className={on ? "rvr" : "rvr off"} key={kind}>
                <span className={on ? "tile ac" : "tile"}>
                  <Icon name={ICONS[kind]} />
                </span>
                <span className="grow">
                  <b>{EVENT_INFO[kind].label}</b>
                  <small>{EVENT_INFO[kind].description}</small>
                </span>
                <Switch checked={on} label={EVENT_INFO[kind].label} onChange={() => toggleKind(kind)} />
              </div>
            );
          })}
        </div>
        {noKind && (
          <div className="rvwarn" role="alert">
            <Icon name="info" />
            No kind is on, so nothing will be posted. Pick at least one to save.
          </div>
        )}
      </section>
    </div>
  );
}

function Row({
  title,
  hint,
  unit,
  label,
  value,
  invalid,
  min,
  max,
  onChange,
}: Readonly<{
  title: string;
  hint: string;
  unit: string;
  label: string;
  value: string;
  invalid: boolean;
  min: number;
  max: number;
  onChange: (value: string) => void;
}>) {
  return (
    <div className="ecrow">
      <span className="grow">
        <b>{title}</b>
        <small>{hint}</small>
      </span>
      <span className="rvunit">
        <Input
          className="rvin"
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          aria-label={label}
          invalid={invalid}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <span>{unit}</span>
      </span>
    </div>
  );
}
