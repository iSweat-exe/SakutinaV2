"use client";

import { useState, useTransition } from "react";
import { saveRandomEvents } from "@/app/servers/[guildId]/events/actions";
import { StatStrip } from "@/components/dashboard/stat-strip";
import { ChannelSelect } from "@/components/settings/channel-select";
import { SettingGroup, SettingRow } from "@/components/settings/setting-row";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { number } from "@/lib/format";
import { EVENT_INFO, EVENT_KINDS, EVENT_LIMITS, describeInterval, orderedKinds, type EventKind, type RandomEvents } from "@/lib/panel-db/events/events-schema";

/** A whole number typed in a field, or `null` when it is empty, not whole or outside `min`..`max`. */
function parsed(text: string, min: number, max: number): number | null {
  const value = Number(text);

  return text.trim() !== "" && Number.isInteger(value) && value >= min && value <= max ? value : null;
}

function EventsSettings({ guildId, events, onEvents }: Readonly<{ guildId: string; events: RandomEvents; onEvents: (events: RandomEvents) => void }>) {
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
  const dirty = channelId !== events.channelId || intervalValue !== events.intervalMinutes || moneyValue !== events.moneyReward || xpValue !== events.xpReward || kinds.size !== saved.size || [...kinds].some((kind) => !saved.has(kind));
  const problem =
    intervalValue === null ? `The delay is between ${EVENT_LIMITS.intervalMin} and ${EVENT_LIMITS.intervalMax} minutes.` : moneyValue === null ? `The coin reward is between ${EVENT_LIMITS.moneyMin} and ${EVENT_LIMITS.moneyMax}.` : xpValue === null ? `The XP reward is between ${EVENT_LIMITS.xpMin} and ${EVENT_LIMITS.xpMax}.` : null;
  const noKind = events.enabled && kinds.size === 0;

  function save(enabled: boolean, done: string) {
    if (pending || intervalValue === null || moneyValue === null || xpValue === null) return;

    setNotice(null);
    start(async () => {
      const result = await saveRandomEvents(guildId, { enabled, channelId, intervalMinutes: intervalValue, kinds: orderedKinds(kinds), moneyReward: moneyValue, xpReward: xpValue });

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
    <>
      <SettingGroup title="Random events" description="When it is time, the bot picks one of the kinds below at random and posts it in the channel. Only one event runs at a time, and it ends by itself after a few minutes. Nothing is written to the database while an event runs: only the winner's coins and XP.">
        <SettingRow label="Post random events" htmlFor="events-enabled" hint="Off, the bot never posts an event; the one in progress simply expires.">
          <Switch id="events-enabled" checked={events.enabled} disabled={pending} onCheckedChange={(next) => save(next, next ? "Random events are on." : "Random events are off.")} />
        </SettingRow>
        <ChannelSelect id="events-channel" label="Events channel" value={channelId} channels={events.textChannels} required={events.enabled} disabled={pending} onChange={setChannelId} hint="Only channels the bot can read and write in are listed. For hangman and math the bot reads this channel's messages; it never keeps them." />
        <SettingRow label="Average delay (minutes)" htmlFor="events-interval" hint={`${EVENT_LIMITS.intervalMin} to ${EVENT_LIMITS.intervalMax}. Each event comes 75% to 125% of this after the last.`}>
          <Input id="events-interval" type="number" min={EVENT_LIMITS.intervalMin} max={EVENT_LIMITS.intervalMax} value={interval} disabled={pending} onChange={(event) => setInterval(event.target.value)} />
        </SettingRow>
        <SettingRow label="Coins per win" htmlFor="events-money" hint={`${number(EVENT_LIMITS.moneyMin)} to ${number(EVENT_LIMITS.moneyMax)}. Paid from the daily salary budget.`}>
          <Input id="events-money" type="number" min={EVENT_LIMITS.moneyMin} max={EVENT_LIMITS.moneyMax} value={money} disabled={pending} onChange={(event) => setMoney(event.target.value)} />
        </SettingRow>
        <SettingRow label="XP per win" htmlFor="events-xp" hint={`${EVENT_LIMITS.xpMin} to ${EVENT_LIMITS.xpMax}. Several kinds give half.`}>
          <Input id="events-xp" type="number" min={EVENT_LIMITS.xpMin} max={EVENT_LIMITS.xpMax} value={xp} disabled={pending} onChange={(event) => setXp(event.target.value)} />
        </SettingRow>
      </SettingGroup>
      <SettingGroup title={`Kinds · ${kinds.size} of ${EVENT_KINDS.length}`} description="Pick which games the bot may post.">
        {EVENT_KINDS.map((kind) => (
          <SettingRow key={kind} label={EVENT_INFO[kind].label} htmlFor={`kind-${kind}`} hint={EVENT_INFO[kind].description}>
            <Switch id={`kind-${kind}`} checked={kinds.has(kind)} disabled={pending} onCheckedChange={(on) => toggleKind(kind, on)} />
          </SettingRow>
        ))}
      </SettingGroup>
      <div className="flex items-center gap-3">
        <Button disabled={pending || !dirty || problem !== null || noKind} onClick={() => save(events.enabled, "Settings saved.")}>
          {pending ? "Saving…" : "Save changes"}
        </Button>
        <span role="status" className={`text-sm ${notice?.tone === "error" || problem || noKind ? "text-danger" : "text-muted-foreground"}`}>
          {notice?.text ?? problem ?? (noKind ? "Choose at least one kind, or turn random events off." : "")}
        </span>
      </div>
    </>
  );
}

export function EventsView({ guildId, events: initial }: Readonly<{ guildId: string; events: RandomEvents }>) {
  const [events, setEvents] = useState(initial);

  return (
    <>
      <StatStrip
        stats={[
          { label: "Status", value: events.enabled ? 1 : 0, note: events.enabled ? "On: posting in the chosen channel" : "Off: nothing is posted" },
          { label: "Average delay", value: events.intervalMinutes, note: `Between two events (${describeInterval(events.intervalMinutes)})` },
          { label: "Members with XP", value: events.xpMembers, note: "Members see theirs with /me xp" },
        ]}
      />
      <EventsSettings guildId={guildId} events={events} onEvents={setEvents} />
    </>
  );
}
