import { Eye, Star, Wifi } from "runeicons-react";
import { Empty } from "@/components/kit/empty";
import { Section } from "@/components/kit/section";
import { StatTiles } from "@/components/kit/stat-tiles";
import { number } from "@/lib/format";
import { PRESENCE_STATUSES, type Presence, type PresenceSeconds, type PresenceStatus } from "@/lib/panel-db/presence/presence-schema";

const LABEL: Record<PresenceStatus, string> = { online: "Online", idle: "Idle", dnd: "Do not disturb", offline: "Offline" };
const BAR: Record<PresenceStatus, string> = {
  online: "bg-tint-green",
  idle: "bg-tint-amber",
  dnd: "bg-tint-rose",
  offline: "bg-muted-foreground/40",
};

const hours = (seconds: number) => `${number(Math.round(seconds / 3600))} h`;
const total = (seconds: PresenceSeconds) => PRESENCE_STATUSES.reduce((sum, status) => sum + seconds[status], 0);

/** Time the members of the server spend online, idle, away or offline, and what they play. Totals only: no member is named. */
export function PresenceView({ presence }: Readonly<{ presence: Presence }>) {
  const everything = total(presence.totals);

  if (everything === 0 && presence.games.length === 0) {
    return (
      <Section icon={Eye} tint="blue" title="Presence" hint={`Last ${presence.days} days`}>
        <Empty
          icon={Eye}
          tint="blue"
          title="No presence recorded yet"
          hint="The bot records presence only when it runs with the Presence intent (TRACK_PRESENCE) enabled."
        />
      </Section>
    );
  }

  const active = presence.totals.online + presence.totals.idle + presence.totals.dnd;
  const peak = Math.max(1, ...presence.daily.map(total));

  return (
    <div className="flex flex-col gap-4">
      <StatTiles
        tiles={[
          { icon: Wifi, tint: "green", label: "Time online", value: hours(presence.totals.online) },
          { icon: Eye, tint: "amber", label: "Idle or busy", value: hours(presence.totals.idle + presence.totals.dnd) },
          { icon: Wifi, tint: "blue", label: "Members seen", value: number(presence.members), note: `Last ${presence.days} days` },
          {
            icon: Star,
            tint: "violet",
            label: "Active share",
            value: `${everything === 0 ? 0 : Math.round((active / everything) * 100)}%`,
            note: "Of the tracked time",
          },
        ]}
      />
      <Section icon={Wifi} tint="green" title="Day by day" hint="Hours of presence summed over every tracked member">
        <ul className="flex flex-col gap-1.5" aria-label="Presence per day">
          {presence.daily.map((day) => {
            const sum = total(day);

            return (
              <li key={day.day} className="flex items-center gap-3 text-xs">
                <span className="w-20 text-muted-foreground tabular-nums">{day.day.slice(5)}</span>
                <div className="flex h-3 flex-1 overflow-hidden rounded-full bg-muted" style={{ maxWidth: "100%" }}>
                  <div className="flex h-full" style={{ width: `${(sum / peak) * 100}%` }}>
                    {PRESENCE_STATUSES.map((status) =>
                      day[status] > 0 ? (
                        <div
                          key={status}
                          className={BAR[status]}
                          style={{ width: `${(day[status] / sum) * 100}%` }}
                          title={`${LABEL[status]} ${hours(day[status])}`}
                        />
                      ) : null,
                    )}
                  </div>
                </div>
                <span className="w-14 text-right tabular-nums">{hours(sum)}</span>
              </li>
            );
          })}
        </ul>
        <ul className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
          {PRESENCE_STATUSES.map((status) => (
            <li key={status} className="flex items-center gap-1.5">
              <span className={`size-2.5 rounded-full ${BAR[status]}`} aria-hidden />
              {LABEL[status]} · {hours(presence.totals[status])}
            </li>
          ))}
        </ul>
      </Section>
      <Section icon={Star} tint="violet" title="Top activities" hint="Games, music, streams and shows, by time" flush>
        {presence.games.length === 0 ? (
          <Empty icon={Star} tint="violet" title="No activity recorded" />
        ) : (
          <ol className="divide-y">
            {presence.games.map((game, index) => (
              <li key={`${game.kind}:${game.name}`} className="flex items-center gap-3 px-4 py-3 text-sm">
                <span className="w-6 text-muted-foreground tabular-nums">{index + 1}</span>
                <span className="min-w-0 flex-1 truncate font-medium">{game.name}</span>
                <span className="text-xs text-muted-foreground capitalize">{game.kind}</span>
                <span className="w-24 text-right tabular-nums">{hours(game.seconds)}</span>
                <span className="w-24 text-right text-xs text-muted-foreground tabular-nums">{number(game.players)} members</span>
              </li>
            ))}
          </ol>
        )}
      </Section>
    </div>
  );
}
