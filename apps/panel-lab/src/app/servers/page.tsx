import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronRight } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { guildIconUrl } from "@/lib/discord-guilds";
import { getMyGuilds } from "@/lib/panel-db/guilds/guilds";

export const metadata: Metadata = { title: "Servers" };

export default function ServersPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-6 md:py-16">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">Your servers</h1>
          <Badge variant="outline">Lab</Badge>
        </div>
        <p className="text-sm text-muted-foreground">Experimental panel built only from shadcn/ui default components.</p>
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
    <div className="flex flex-col gap-3">
      {guilds.map((guild) => {
        const name = guild.name ?? `Server ${guild.id}`;
        const icon = guildIconUrl(guild);

        return (
          <Link key={guild.id} href={`/servers/${guild.id}/dashboard`} className="rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <Card className="gap-0 py-4 transition-colors hover:bg-accent/40">
              <CardHeader className="items-center [grid-template-columns:auto_1fr_auto] gap-x-4 gap-y-0.5">
                <Avatar className="row-span-2 size-10">
                  {icon ? <AvatarImage src={icon} alt="" /> : null}
                  <AvatarFallback>{name.slice(0, 2).toUpperCase()}</AvatarFallback>
                </Avatar>
                <CardTitle>{name}</CardTitle>
                <CardDescription>{guild.memberCount === null ? "Bot not on this server" : `${guild.memberCount.toLocaleString("en-US")} members`}</CardDescription>
                <CardAction className="col-start-3 row-span-2 flex items-center gap-2 self-center">
                  <Badge variant={guild.role === "owner" ? "default" : "secondary"}>{guild.role}</Badge>
                  <ChevronRight className="size-4 text-muted-foreground" />
                </CardAction>
              </CardHeader>
            </Card>
          </Link>
        );
      })}
    </div>
  );
}

function ServerListFallback() {
  return (
    <div className="flex flex-col gap-3" aria-hidden="true">
      {[0, 1].map((i) => (
        <Skeleton key={i} className="h-[74px] rounded-xl" />
      ))}
    </div>
  );
}
