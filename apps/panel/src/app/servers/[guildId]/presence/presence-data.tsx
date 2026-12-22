import { EmptyState, KpiStrip, Section } from "@/v2";
import { GuildPage } from "@/v2/guild-page";
import { applicationIcons } from "@/lib/discord-app-icons";
import { getPresence } from "@/lib/panel-db/presence/presence";
import { PRESENCE_STATUSES, type PresenceSeconds, type PresenceStatus } from "@/lib/panel-db/presence/presence-schema";

const LABEL: Record<PresenceStatus, string> = { online: "Online", idle: "Idle", dnd: "Do not disturb", offline: "Offline" };
const COLOR: Record<PresenceStatus, string | undefined> = { online: "#3BA56F", idle: "#E0A53A", dnd: "#D6584B", offline: undefined };

const hours = (seconds: number) => Math.round(seconds / 3600);
const n = (value: number) => value.toLocaleString("en-GB");
const total = (seconds: PresenceSeconds) => PRESENCE_STATUSES.reduce((sum, status) => sum + seconds[status], 0);

/** Overlays reuse the game's name ("Fortnite with Medal"): they share its colour and initials. */
const baseName = (name: string) => name.replace(/ (with|Tracker).*$/, "");

function tintOf(name: string) {
  let hue = 0;
  for (const c of baseName(name)) hue = (hue * 31 + c.charCodeAt(0)) % 360;
  return { background: `hsl(${hue} 38% 90%)`, color: `hsl(${hue} 40% 28%)` };
}

const initialsOf = (name: string, kind: string) =>
  kind.toLowerCase() === "listening"
    ? "♪"
    : baseName(name)
        .split(/\s+/)
        .slice(0, 2)
        .map((word) => word[0] ?? "")
        .join("")
        .toUpperCase();

/** Time the members spend online, idle, busy or away, and what they play. Totals only: no member is named. Reads cookies: render it inside <Suspense>. */
export function PresenceData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage
      params={params}
      title="Presence"
      load={async (guildId) => {
        const presence = await getPresence(guildId, 14);
        return { ...presence, icons: await applicationIcons(presence.games.map((game) => game.applicationId)) };
      }}
      description={(serverName, presence) => `${serverName} · What members were doing, over the last ${presence.days} days`}
    >
      {(presence) => {
        const everything = total(presence.totals);
        if (everything === 0 && presence.games.length === 0) {
          return (
            <EmptyState
              icon="signal"
              title="No presence recorded yet"
              hint="The bot records presence only when it runs with the Presence intent (TRACK_PRESENCE) enabled."
            />
          );
        }

        const active = presence.totals.online + presence.totals.idle + presence.totals.dnd;
        const peak = Math.max(1, ...presence.daily.map(total));

        return (
          <>
            <KpiStrip
              items={[
                { label: "Time online", value: `${n(hours(presence.totals.online))} h` },
                { label: "Idle or busy", value: `${n(hours(presence.totals.idle + presence.totals.dnd))} h` },
                { label: "Members seen", value: n(presence.members), context: `Last ${presence.days} days` },
                {
                  label: "Active share",
                  value: `${everything === 0 ? 0 : Math.round((active / everything) * 100)}%`,
                  context: "Of the tracked time",
                },
              ]}
            />
            <Section title="Day by day" caption="Hours of presence summed over every tracked member.">
              <div>
                {presence.daily.map((day) => {
                  const sum = total(day);
                  return (
                    <div className="dr" key={day.day}>
                      <span className="d">{day.day.slice(5)}</span>
                      <span
                        className="tr"
                        role="img"
                        aria-label={PRESENCE_STATUSES.map((s) => `${LABEL[s]} ${hours(day[s])} h`).join(", ")}
                      >
                        <span style={{ display: "flex", width: `${(sum / peak) * 100}%`, height: "100%" }}>
                          {PRESENCE_STATUSES.filter((status) => status !== "offline" && day[status] > 0).map((status) => (
                            <b key={status} style={{ width: `${(day[status] / sum) * 100}%`, background: COLOR[status] }} />
                          ))}
                        </span>
                      </span>
                      <span className="h">{hours(sum)} h</span>
                    </div>
                  );
                })}
                <div className="lg">
                  {PRESENCE_STATUSES.map((status) => (
                    <span key={status}>
                      <i className="rd" style={{ ["--c" as string]: COLOR[status] }} />
                      {LABEL[status]} · {n(hours(presence.totals[status]))} h
                    </span>
                  ))}
                </div>
              </div>
            </Section>
            <Section title="Top activities" caption="Games, music, streams and shows, by time.">
              {presence.games.length === 0 ? (
                <EmptyState icon="pulse" title="No activity recorded" />
              ) : (
                <div className="feed">
                  {presence.games.map((game, index) => (
                    <div className="ta" key={`${game.kind}:${game.name}`}>
                      <span className="n">{index + 1}</span>
                      <span
                        className="gi"
                        aria-hidden
                        style={game.applicationId && presence.icons.get(game.applicationId) ? undefined : tintOf(game.name)}
                      >
                        {game.applicationId && presence.icons.get(game.applicationId) ? (
                          // eslint-disable-next-line @next/next/no-img-element -- Discord CDN icon, size fixed by the tile
                          <img src={presence.icons.get(game.applicationId)} alt="" />
                        ) : (
                          initialsOf(game.name, game.kind)
                        )}
                      </span>
                      <span className="grow">
                        <b>{game.name}</b>
                      </span>
                      <span className="k">{game.kind}</span>
                      <span className="hh">{n(hours(game.seconds))} h</span>
                      <span className="m">
                        {n(game.players)} {game.players === 1 ? "member" : "members"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Section>
          </>
        );
      }}
    </GuildPage>
  );
}
