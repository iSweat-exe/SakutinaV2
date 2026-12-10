import Link from "next/link";
import { UnfoldVertical } from "runeicons-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { guildIconUrl } from "@/lib/discord-guilds";
import { guildIdOrNotFound } from "@/lib/guild-id";
import { getMyGuilds } from "@/lib/panel-db/guilds/guilds";

/** Serveur courant et menu pour en changer. Lit la session et la route : à rendre dans un <Suspense>. */
export async function GuildSwitcher({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  const guildId = guildIdOrNotFound((await params).guildId);
  const guilds = (await getMyGuilds().catch(() => null)) ?? [];
  const current = guilds.find((guild) => guild.id === guildId) ?? null;
  const name = current?.name ?? `Server ${guildId}`;
  const icon = current ? guildIconUrl(current) : null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="h-12 w-full justify-start gap-3 px-3">
          <Avatar className="size-7">
            {icon ? <AvatarImage src={icon} alt="" /> : null}
            <AvatarFallback className="text-xs">{name.slice(0, 2).toUpperCase()}</AvatarFallback>
          </Avatar>
          <span className="min-w-0 flex-1 truncate text-left">{name}</span>
          <span className="text-muted-foreground">
            <UnfoldVertical size={16} />
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>Servers</DropdownMenuLabel>
        {guilds.map((guild) => (
          <DropdownMenuItem key={guild.id} asChild>
            <Link href={`/servers/${guild.id}/dashboard`}>{guild.name ?? `Server ${guild.id}`}</Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/servers">All servers</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function GuildSwitcherFallback() {
  return <Skeleton className="h-12 w-full" />;
}
