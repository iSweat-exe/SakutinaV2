import { AutoRefresh, EmptyState, KpiStrip, Section, Tile } from "@/v2";
import { GuildPage } from "@/v2/guild-page";
import type { IconName } from "@/v2";
import { getActivityRooms } from "@/lib/panel-db/activity-rooms/activity-rooms";
import type { ActivityRoom } from "@/lib/panel-db/activity-rooms/activity-rooms-schema";

/** The snapshot is published every 15 s by the bot: refreshing a bit faster than that is enough. */
const REFRESH_MS = 10_000;

const GAMES: Record<string, Readonly<{ title: string; icon: IconName }>> = {
  blackjack: { title: "Blackjack", icon: "dice" },
  roulette: { title: "Roulette", icon: "sparkle" },
  slots: { title: "Slots", icon: "star" },
  snake: { title: "Snake Battle", icon: "bolt" },
  poker: { title: "Poker", icon: "dice" },
  dice: { title: "Dice", icon: "box" },
};

const PHASES: Record<ActivityRoom["phase"], Readonly<{ label: string; tone: "ok" | "warn" | "idle" }>> = {
  voting: { label: "Choosing a game", tone: "idle" },
  launching: { label: "Starting", tone: "warn" },
  open: { label: "In play", tone: "ok" },
};

const n = (value: number) => value.toLocaleString("en-GB");

function openFor(iso: string, now: number): string {
  const minutes = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return "just opened";
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
}

/** Casino rooms open in voice channels right now, live. Reads cookies: render it inside <Suspense>. */
export function ActivityData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage
      params={params}
      title="Activity"
      load={getActivityRooms}
      description={(serverName) => `${serverName} · Casino rooms open in voice channels`}
    >
      {(activity) => {
        const now = new Date(activity.generatedAt).getTime();
        const rooms = activity.rooms;
        return (
          <>
            <AutoRefresh ms={REFRESH_MS} />
            <div className={`acb${rooms.length > 0 ? "" : " idle"}`} role="status">
              <Tile icon="signal" accent={rooms.length > 0} />
              <span className="grow">
                <b>{rooms.length > 0 ? `${rooms.length} ${rooms.length === 1 ? "room" : "rooms"} open` : "No room open"}</b>
                <small>Live: this page refreshes every few seconds. Rooms follow voice channels where the Activity is launched.</small>
              </span>
            </div>
            <KpiStrip
              items={[
                { label: "Open rooms", value: n(rooms.length) },
                { label: "Connected", value: n(rooms.reduce((sum, room) => sum + room.members, 0)) },
                { label: "At a table", value: n(rooms.reduce((sum, room) => sum + room.players, 0)) },
              ]}
            />
            <Section title="Rooms" caption="One per voice channel.">
              {rooms.length === 0 ? (
                <EmptyState
                  icon="pulse"
                  title="Nobody is in the Activity right now"
                  hint="Start it from a voice channel: its room appears here within a few seconds."
                />
              ) : (
                <div>
                  {rooms.map((room) => {
                    const game = room.game ? (GAMES[room.game] ?? { title: room.game, icon: "box" as IconName }) : null;
                    const phase = PHASES[room.phase];
                    return (
                      <div className="acr" key={room.channelId}>
                        <Tile icon={game?.icon ?? "users"} accent={room.phase === "open"} />
                        <span className="grow">
                          <b>{game?.title ?? "Lobby"}</b>
                          <small>
                            Voice channel {room.channelId} · open for {openFor(room.openedAt, now)}
                          </small>
                        </span>
                        <span className="cnt2">
                          {n(room.members)} connected · {n(room.players)} at the table
                          {room.spectators > 0 ? ` · ${n(room.spectators)} watching` : ""}
                        </span>
                        <span className={`acst ${phase.tone === "ok" ? "" : phase.tone === "warn" ? "wait" : "idle"}`}>
                          <i />
                          {phase.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </Section>
            <p className="acn">
              Counters only: no player, bet or card is shown here. Money moves through the same ledger as the /casino commands.
            </p>
          </>
        );
      }}
    </GuildPage>
  );
}
