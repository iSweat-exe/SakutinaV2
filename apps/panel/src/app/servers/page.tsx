import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronRight, LayoutGrid, Star, Users } from "runeicons-react";
import { IconTile } from "@/components/kit/icon-tile";
import { Status } from "@/components/kit/status";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { guildIconUrl } from "@/lib/discord-guilds";
import { getMyGuilds } from "@/lib/panel-db/guilds/guilds";

export const metadata: Metadata = { title: "Servers" };

export default function ServersPage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 p-6 md:py-16">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-3">
          <IconTile icon={LayoutGrid} tint="blue" size="lg" />
          <h1 className="font-display text-2xl font-semibold tracking-tight">Your servers</h1>
        </div>
      </div>
      <Suspense fallback={<ServerListFallback />}>
        <ServerList />
      </Suspense>
    </main>
  );
}

async function ServerList() {
  const guilds = await getMyGuilds().catch(() => null);

  if (guilds === null) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Database unavailable</AlertTitle>
        <AlertDescription>The servers could not be loaded. Is `bun run dev:local` running?</AlertDescription>
      </Alert>
    );
  }

  if (guilds.length === 0) {
    return (
      <Alert>
        <AlertTitle>No server</AlertTitle>
        <AlertDescription>You manage no server the bot is on.</AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {guilds.map((guild) => {
        const name = guild.name ?? `Server ${guild.id}`;
        const icon = guildIconUrl(guild);

        return (
          <Link
            key={guild.id}
            href={`/servers/${guild.id}/dashboard`}
            className="group rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <div className="flex items-center gap-4 rounded-xl border bg-card p-4 transition-colors group-hover:bg-accent">
              <Avatar className="size-12">
                {icon ? <AvatarImage src={icon} alt="" /> : null}
                <AvatarFallback>{name.slice(0, 2).toUpperCase()}</AvatarFallback>
              </Avatar>
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <span className="truncate font-semibold">{name}</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Status tint={guild.role === "owner" ? "amber" : "blue"}>
                    {guild.role === "owner" ? <Star size={12} /> : null}
                    {guild.role}
                  </Status>
                  {guild.memberCount === null ? (
                    <Status tint="rose" dot>
                      Bot not here
                    </Status>
                  ) : (
                    <Status>
                      <Users size={12} /> {guild.memberCount.toLocaleString("en-US")}
                    </Status>
                  )}
                </div>
              </div>
              <span className="text-muted-foreground transition-transform group-hover:translate-x-0.5">
                <ChevronRight size={18} />
              </span>
            </div>
          </Link>
        );
      })}
    </div>
  );
}

function ServerListFallback() {
  return (
    <div className="grid gap-3 sm:grid-cols-2" aria-hidden="true">
      {[0, 1].map((i) => (
        <Skeleton key={i} className="h-[82px] rounded-xl" />
      ))}
    </div>
  );
}
