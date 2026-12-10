"use client";

import { useState, useTransition } from "react";
import { saveRandomEvents } from "@/app/servers/[guildId]/manage/events/actions";
import { ChannelSelect } from "@/components/community/community-view";
import { BTN_PRIMARY, Field, NoticeLine, type Notice } from "@/components/shop/shop-ui";
import { Card, CardTitle } from "@/components/ui/card";
import { SettingRow } from "@/components/ui/setting-row";
import { StatCard, StatGrid } from "@/components/ui/stat-card";
import { Switch } from "@/components/ui/switch";
import { number } from "@/lib/format";
import { EVENT_INFO, EVENT_KINDS, EVENT_LIMITS, describeInterval, orderedKinds, type EventKind, type RandomEvents } from "@/lib/panel-db/events/events-schema";

/** A whole number typed in a field, or `null` when it is empty, not whole or outside `min`..`max`. */
function parsed(text: string, min: number, max: number): number | null {
  const value = Number(text);

  return text.trim() !== "" && Number.isInteger(value) && value >= min && value <= max ? value : null;
}

/** Everything the administrator can change, in one card: nothing is saved until Save, except the switch (which saves what is on screen). */
function EventsCard({ guildId, events, onEvents }: Readonly<{ guildId: string; events: RandomEvents; onEvents: (events: RandomEvents) => void }>) {
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<Notice | null>(null);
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

  function save(enabled: boolean, done: string) {
    if (pending || intervalValue === null || moneyValue === null || xpValue === null) {
      return;
    }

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

  const toggleKind = (kind: EventKind, on: boolean) => {
    const next = new Set(kinds);

    if (on) next.add(kind);
    else next.delete(kind);

    setKinds(next);
  };

  return (
    <Card labelledBy="h-events" className="gap-4 px-5 pt-[18px] pb-[22px]">
      <CardTitle id="h-events">Events</CardTitle>
      <p className="m-0 text-[13px] leading-snug text-muted">
        When it is time, the bot picks one of the kinds below at random and posts it in the channel. Only one event runs at a time, and it ends by itself after a few minutes if nobody wins. Nothing is written to the database while an event runs: only the winner&apos;s coins and XP.
      </p>
      <SettingRow label={events.enabled ? "Random events are on" : "Random events are off"} description="Off, the bot never posts an event; the one in progress simply expires.">
        <Switch label={events.enabled ? "Random events on" : "Random events off"} checked={events.enabled} onChange={(next) => save(next, next ? "Random events are on." : "Random events are off.")} />
      </SettingRow>
      <ChannelSelect
        id="events-channel"
        label="Events channel"
        value={channelId}
        channels={events.textChannels}
        required={events.enabled}
        disabled={pending}
        onChange={setChannelId}
        hint="Only channels the bot can read and write in are listed. For hangman and math the bot reads the messages of this channel; it never keeps them."
      />
      <fieldset className="m-0 flex min-w-0 flex-col gap-2 rounded-xl border border-line p-3.5">
        <legend className="px-1.5 text-sm font-semibold">
          Kinds <span className="font-normal text-muted">· {kinds.size} of {EVENT_KINDS.length}</span>
        </legend>
        {EVENT_KINDS.map((kind) => (
          <label key={kind} className="flex min-h-11 cursor-pointer items-start gap-2.5 py-1 text-sm">
            <input type="checkbox" className="mt-0.5 size-[18px] accent-[var(--color-accent)]" checked={kinds.has(kind)} disabled={pending} onChange={(event) => toggleKind(kind, event.target.checked)} />
            <span>
              <span className="font-medium">{EVENT_INFO[kind].label}</span>
              <span className="block text-xs leading-snug text-muted">{EVENT_INFO[kind].description}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr))]">
        <Field label="Average delay (minutes)" htmlFor="events-interval" hint={`${EVENT_LIMITS.intervalMin} to ${EVENT_LIMITS.intervalMax}. Each event comes 75% to 125% of this after the last.`}>
          <input id="events-interval" className="field" type="number" min={EVENT_LIMITS.intervalMin} max={EVENT_LIMITS.intervalMax} inputMode="numeric" value={interval} disabled={pending} onChange={(event) => setInterval(event.target.value)} />
        </Field>
        <Field label="Coins per win" htmlFor="events-money" hint={`${number(EVENT_LIMITS.moneyMin)} to ${number(EVENT_LIMITS.moneyMax)}. Paid from the daily salary budget.`}>
          <input id="events-money" className="field" type="number" min={EVENT_LIMITS.moneyMin} max={EVENT_LIMITS.moneyMax} inputMode="numeric" value={money} disabled={pending} onChange={(event) => setMoney(event.target.value)} />
        </Field>
        <Field label="XP per win" htmlFor="events-xp" hint={`${EVENT_LIMITS.xpMin} to ${EVENT_LIMITS.xpMax}. A math challenge gives half.`}>
          <input id="events-xp" className="field" type="number" min={EVENT_LIMITS.xpMin} max={EVENT_LIMITS.xpMax} inputMode="numeric" value={xp} disabled={pending} onChange={(event) => setXp(event.target.value)} />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={BTN_PRIMARY} disabled={pending || !dirty || problem !== null || (events.enabled && kinds.size === 0)} onClick={() => save(events.enabled, "Settings saved.")}>
          Save
        </button>
        <NoticeLine notice={notice ?? (problem ? { tone: "error", text: problem } : events.enabled && kinds.size === 0 ? { tone: "error", text: "Choose at least one kind, or turn random events off." } : null)} />
      </div>
    </Card>
  );
}

/** The random events page: the switch and form, with the numbers that matter on top. */
export function EventsView({ guildId, events: initial }: Readonly<{ guildId: string; events: RandomEvents }>) {
  const [events, setEvents] = useState(initial);

  return (
    <>
      <StatGrid>
        <StatCard label="Status" value={events.enabled ? "On" : "Off"} sub={events.enabled ? "Posting in the chosen channel" : "Nothing is posted"} />
        <StatCard label="Average delay" value={describeInterval(events.intervalMinutes)} sub="Between two events" />
        <StatCard label="Members with XP" value={number(events.xpMembers)} sub="Members see theirs with /me xp" />
      </StatGrid>
      <EventsCard guildId={guildId} events={events} onEvents={setEvents} />
    </>
  );
}
