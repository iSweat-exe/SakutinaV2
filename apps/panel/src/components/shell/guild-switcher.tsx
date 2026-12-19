import Link from "next/link";
import { Check, LayoutGrid, UnfoldVertical } from "runeicons-react";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { guildIconUrl } from "@/lib/discord-guilds";
import { guildIdOrNotFound } from "@/lib/guild-id";
import { getMyGuilds } from "@/lib/panel-db/guilds/guilds";
import type { PanelGuild } from "@/lib/panel-db/guilds/guilds-schema";

const nameOf = (guild: PanelGuild) => guild.name ?? `Server ${guild.id}`;

/** Photo du serveur, ou ses initiales quand il n'en a pas (ou quand l'image ne charge pas). */
function GuildPicture({ guild, className }: Readonly<{ guild: PanelGuild; className?: string }>) {
  const icon = guildIconUrl(guild);

  return (
    <Avatar className={cn("shrink-0", className)}>
      {icon ? <AvatarImage src={icon} alt="" /> : null}
      <AvatarFallback className="text-[10px] font-medium">{nameOf(guild).slice(0, 2).toUpperCase()}</AvatarFallback>
    </Avatar>
  );
}

/** Serveur courant et menu pour en changer. Lit la session et la route : à rendre dans un <Suspense>. */
export async function GuildSwitcher({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  const guildId = guildIdOrNotFound((await params).guildId);
  const guilds = (await getMyGuilds().catch(() => null)) ?? [];
  const current = guilds.find((guild) => guild.id === guildId) ?? null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="h-10 w-full justify-start gap-2.5 overflow-hidden px-[7px]">
          {current ? <GuildPicture guild={current} className="size-6" /> : <Skeleton className="size-6 rounded-full" />}
          <span className="sb-label min-w-0 flex-1 truncate text-left">{current ? nameOf(current) : `Server ${guildId}`}</span>
          <span className="sb-label text-muted-foreground">
            <UnfoldVertical size={16} />
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-(--radix-dropdown-menu-trigger-width) min-w-56">
        <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Switch server</DropdownMenuLabel>
        {guilds.map((guild) => (
          <DropdownMenuItem key={guild.id} asChild className="gap-2.5">
            <Link href={`/servers/${guild.id}/dashboard`}>
              <GuildPicture guild={guild} className="size-6" />
              <span className="min-w-0 flex-1 truncate">{nameOf(guild)}</span>
              {guild.id === guildId ? (
                <span className="text-foreground" role="img" aria-label="Current server">
                  <Check size={16} />
                </span>
              ) : null}
            </Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="gap-2.5">
          <Link href="/servers">
            <span className="flex size-6 items-center justify-center text-muted-foreground">
              <LayoutGrid size={16} />
            </span>
            <span className="flex-1">All servers</span>
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function GuildSwitcherFallback() {
  return <Skeleton className="h-10 w-full" />;
}
