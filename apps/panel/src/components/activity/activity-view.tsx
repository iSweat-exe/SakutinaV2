"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Box, Layers2, Sparkles, Star, Users, Wifi, Zap, type IconComponent } from "runeicons-react";
import { Empty } from "@/components/kit/empty";
import { IconTile } from "@/components/kit/icon-tile";
import { Status } from "@/components/kit/status";
import { StatTiles } from "@/components/kit/stat-tiles";
import type { Tint } from "@/components/kit/tint";
import { number } from "@/lib/format";
import type { ActivityRoom, ActivityRooms } from "@/lib/panel-db/activity-rooms/activity-rooms-schema";

/** The snapshot is published every 15 s by the bot: refreshing a bit faster than that is enough. */
const REFRESH_MS = 10_000;

const GAMES: Record<string, Readonly<{ title: string; icon: IconComponent; tint: Tint }>> = {
  blackjack: { title: "Blackjack", icon: Layers2, tint: "rose" },
  roulette: { title: "Roulette", icon: Sparkles, tint: "green" },
  slots: { title: "Slots", icon: Star, tint: "amber" },
  snake: { title: "Snake Battle", icon: Zap, tint: "teal" },
  poker: { title: "Poker", icon: Layers2, tint: "violet" },
  dice: { title: "Dice", icon: Box, tint: "blue" },
};

const PHASES: Record<ActivityRoom["phase"], Readonly<{ label: string; tint: Tint }>> = {
  voting: { label: "Choosing a game", tint: "neutral" },
  launching: { label: "Starting", tint: "amber" },
  open: { label: "In play", tint: "green" },
};

function minutesSince(iso: string, now: number): string {
  const minutes = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));

  if (minutes < 1) return "just opened";
  if (minutes < 60) return `${minutes} min`;

  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
}

function RoomRow({ room, now }: Readonly<{ room: ActivityRoom; now: number }>) {
  const game = room.game ? (GAMES[room.game] ?? { title: room.game, icon: Box, tint: "neutral" as Tint }) : null;
  const phase = PHASES[room.phase];

  return (
    <li className="flex items-center gap-3 rounded-xl border bg-card p-4">
      <IconTile icon={game?.icon ?? Users} tint={game?.tint ?? "neutral"} size="lg" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="font-semibold">{game?.title ?? "Lobby"}</span>
        <span className="truncate text-xs text-muted-foreground">
          Voice channel <code>{room.channelId}</code> · open for {minutesSince(room.openedAt, now)}
        </span>
      </div>
      <div className="hidden flex-col items-end text-xs tabular-nums text-muted-foreground sm:flex">
        <span>
          {number(room.members)} connected · {number(room.players)} at the table
        </span>
        {room.spectators > 0 ? <span>{number(room.spectators)} watching</span> : null}
      </div>
      <Status tint={phase.tint} dot>
        {phase.label}
      </Status>
    </li>
  );
}

export function ActivityView({ activity }: Readonly<{ activity: ActivityRooms }>) {
  const router = useRouter();
  const now = new Date(activity.generatedAt).getTime();
  const rooms = activity.rooms;
  const members = rooms.reduce((sum, room) => sum + room.members, 0);
  const players = rooms.reduce((sum, room) => sum + room.players, 0);

  useEffect(() => {
    const timer = setInterval(() => router.refresh(), REFRESH_MS);

    return () => clearInterval(timer);
  }, [router]);

  return (
    <>
      <div
        className={`flex items-center gap-4 rounded-xl border p-4 ${rooms.length > 0 ? "border-tint-green/30 bg-tint-green/10" : "bg-card"}`}
      >
        <IconTile icon={Wifi} tint={rooms.length > 0 ? "green" : "neutral"} size="lg" />
        <div className="flex flex-1 flex-col">
          <span className="font-semibold">
            {rooms.length > 0 ? `${rooms.length} ${rooms.length === 1 ? "room" : "rooms"} open` : "No room open"}
          </span>
          <span className="text-xs text-muted-foreground">
            Live: this page refreshes every few seconds. Rooms follow voice channels where the Activity is launched.
          </span>
        </div>
      </div>
      <StatTiles
        tiles={[
          { icon: Box, tint: "blue", label: "Open rooms", value: number(rooms.length) },
          { icon: Users, tint: "violet", label: "Connected", value: number(members) },
          { icon: Star, tint: "amber", label: "At a table", value: number(players) },
        ]}
      />
      {rooms.length === 0 ? (
        <div className="rounded-xl border bg-card">
          <Empty
            icon={Wifi}
            title="Nobody is in the Activity right now"
            hint="Start it from a voice channel: its room appears here within a few seconds."
          />
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {rooms.map((room) => (
            <RoomRow key={room.channelId} room={room} now={now} />
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">
        Counters only: no player, bet or card is shown here. Money moves through the same ledger as the /casino commands.
      </p>
    </>
  );
}
