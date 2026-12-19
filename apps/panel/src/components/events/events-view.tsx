"use client";

import { useState, useTransition } from "react";
import { saveRandomEvents } from "@/app/servers/[guildId]/events/actions";
import { CountUp } from "@/components/dashboard/count-up";
import { StatTiles } from "@/components/kit/stat-tiles";
import { Check, Clock, Sparkles, Zap } from "runeicons-react";

import { Section } from "@/components/kit/section";

import { ChannelSelect } from "@/components/settings/channel-select";
import { SettingGroup, SettingRow } from "@/components/settings/setting-row";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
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
import { SwapLabel } from "@/components/kit/swap-label";

/** A whole number typed in a field, or `null` when it is empty, not whole or outside `min`..`max`. */
function parsed(text: string, min: number, max: number): number | null {
  const value = Number(text);

  return text.trim() !== "" && Number.isInteger(value) && value >= min && value <= max ? value : null;
}

function EventsSettings({
  guildId,
  events,
  onEvents,
}: Readonly<{ guildId: string; events: RandomEvents; onEvents: (events: RandomEvents) => void }>) {
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [channelId, setChannelId] = useState(events.channelId);
  const [interval, setInterval] = useState(String(events.intervalMinutes));
  const [money, setMoney] = useState(String(events.moneyReward));
  const [xp, setXp] = useState(String(events.xpReward));
  const [kinds, setKinds] = useState<ReadonlySet<EventKind>>(() => new Set(events.kinds));
  const intervalValue = parsed(interval, EVENT_LIMITS.intervalMin, EVENT_LIMITS.intervalMax);
  const moneyValue = parsed(money, EVENT_LIMITS.moneyMin, EVENT_LIMITS.moneyMax);
  const xpValue = parsed(xp, EVENT_LIMITS.xpMin, EVENT_LIMITS.xpMax);
  const saved = new Set(events.kinds);
  const dirty =
    channelId !== events.channelId ||
    intervalValue !== events.intervalMinutes ||
    moneyValue !== events.moneyReward ||
    xpValue !== events.xpReward ||
    kinds.size !== saved.size ||
    [...kinds].some((kind) => !saved.has(kind));
  const problem =
    intervalValue === null
      ? `The delay is between ${EVENT_LIMITS.intervalMin} and ${EVENT_LIMITS.intervalMax} minutes.`
      : moneyValue === null
        ? `The coin reward is between ${EVENT_LIMITS.moneyMin} and ${EVENT_LIMITS.moneyMax}.`
        : xpValue === null
          ? `The XP reward is between ${EVENT_LIMITS.xpMin} and ${EVENT_LIMITS.xpMax}.`
          : null;
  const noKind = events.enabled && kinds.size === 0;

  function save(enabled: boolean, done: string) {
    if (pending || intervalValue === null || moneyValue === null || xpValue === null) return;

    setNotice(null);
    start(async () => {
      const result = await saveRandomEvents(guildId, {
        enabled,
        channelId,
        intervalMinutes: intervalValue,
        kinds: orderedKinds(kinds),
        moneyReward: moneyValue,
        xpReward: xpValue,
      });

      if (result.ok) {
        onEvents(result.data);
        setNotice({ tone: "ok", text: done });
      } else {
        setNotice({ tone: "error", text: result.message });
      }
    });
  }

  function toggleKind(kind: EventKind, on: boolean) {
    const next = new Set(kinds);

    if (on) next.add(kind);
    else next.delete(kind);

    setKinds(next);
  }

  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <SettingGroup title="Schedule" icon={Clock} tint="blue" description="One event at a time">
        <SettingRow label="Post random events" htmlFor="events-enabled" hint="Off: nothing is posted">
          <Switch
            id="events-enabled"
            checked={events.enabled}
            disabled={pending}
            onCheckedChange={(next) => save(next, next ? "Random events are on." : "Random events are off.")}
          />
        </SettingRow>
        <ChannelSelect
          id="events-channel"
          label="Events channel"
          value={channelId}
          channels={events.textChannels}
          required={events.enabled}
          disabled={pending}
          onChange={setChannelId}
          hint="Where events are posted"
        />
        <SettingRow label="Delay (min)" htmlFor="events-interval" hint={`${EVENT_LIMITS.intervalMin} to ${EVENT_LIMITS.intervalMax}, ±25%`}>
          <Input
            id="events-interval"
            type="number"
            min={EVENT_LIMITS.intervalMin}
            max={EVENT_LIMITS.intervalMax}
            value={interval}
            disabled={pending}
            onChange={(event) => setInterval(event.target.value)}
          />
        </SettingRow>
        <SettingRow
          label="Coins per win"
          htmlFor="events-money"
          hint={`${number(EVENT_LIMITS.moneyMin)} to ${number(EVENT_LIMITS.moneyMax)}`}
        >
          <Input
            id="events-money"
            type="number"
            min={EVENT_LIMITS.moneyMin}
            max={EVENT_LIMITS.moneyMax}
            value={money}
            disabled={pending}
            onChange={(event) => setMoney(event.target.value)}
          />
        </SettingRow>
        <SettingRow label="XP per win" htmlFor="events-xp" hint={`${EVENT_LIMITS.xpMin} to ${EVENT_LIMITS.xpMax}`}>
          <Input
            id="events-xp"
            type="number"
            min={EVENT_LIMITS.xpMin}
            max={EVENT_LIMITS.xpMax}
            value={xp}
            disabled={pending}
            onChange={(event) => setXp(event.target.value)}
          />
        </SettingRow>
      </SettingGroup>
      <Section icon={Sparkles} tint="violet" title="Kinds" hint={`${kinds.size} of ${EVENT_KINDS.length} on`}>
        <div className="grid gap-2 sm:grid-cols-2">
          {EVENT_KINDS.map((kind) => {
            const on = kinds.has(kind);

            return (
              <button
                key={kind}
                type="button"
                disabled={pending}
                aria-pressed={on}
                onClick={() => toggleKind(kind, !on)}
                className={`flex items-center gap-3 rounded-lg border p-3 text-left transition-colors ${on ? "border-tint-violet/40 bg-tint-violet/10" : "hover:bg-accent"}`}
              >
                <span
                  className={`grid size-5 shrink-0 place-items-center rounded-full border ${on ? "border-tint-violet bg-tint-violet text-background" : "border-input"}`}
                >
                  {on ? <Check size={12} /> : null}
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm font-medium">{EVENT_INFO[kind].label}</span>
                  <span className="line-clamp-2 text-xs text-muted-foreground">{EVENT_INFO[kind].description}</span>
                </span>
              </button>
            );
          })}
        </div>
      </Section>
      <div className="flex items-center gap-3">
        <Button disabled={pending || !dirty || problem !== null || noKind} onClick={() => save(events.enabled, "Settings saved.")}>
          <SwapLabel active={pending} idle="Save changes" busy="Saving…" />
        </Button>
        <span
          role="status"
          className={`text-sm ${notice?.tone === "error" || problem || noKind ? "text-danger" : "text-muted-foreground"}`}
        >
          {notice?.text ?? problem ?? (noKind ? "Pick at least one kind." : "")}
        </span>
      </div>
    </div>
  );
}

export function EventsView({ guildId, events: initial }: Readonly<{ guildId: string; events: RandomEvents }>) {
  const [events, setEvents] = useState(initial);

  return (
    <>
      <StatTiles
        tiles={[
          {
            icon: Zap,
            tint: events.enabled ? "green" : "neutral",
            label: "Status",
            value: events.enabled ? "On" : "Off",
            note: events.enabled ? "posting" : "paused",
          },
          {
            icon: Clock,
            tint: "blue",
            label: "Delay",
            value: <>{events.intervalMinutes} min</>,
            note: describeInterval(events.intervalMinutes),
          },
          {
            icon: Sparkles,
            tint: "violet",
            label: "Members with XP",
            value: <CountUp value={events.xpMembers} />,
            note: "see theirs with /me xp",
          },
        ]}
      />
      <EventsSettings guildId={guildId} events={events} onEvents={setEvents} />
    </>
  );
}
