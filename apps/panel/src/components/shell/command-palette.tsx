"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CornerDownRight, Search, Server } from "runeicons-react";
import { Button } from "@/components/ui/button";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { NAV } from "./nav";

export type PaletteServer = Readonly<{ id: string; name: string }>;

/** Palette de commandes (Ctrl/⌘ + K) : aller à une page ou changer de serveur. */
export function CommandPalette({ guildId, servers }: Readonly<{ guildId: string; servers: ReadonlyArray<PaletteServer> }>) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  return (
    <>
      <Button
        variant="outline"
        className="w-9 justify-center px-0 text-muted-foreground sm:w-64 sm:justify-start sm:px-3"
        onClick={() => setOpen(true)}
        aria-label="Search"
      >
        <Search />
        <span className="hidden sm:inline">Search…</span>
        <kbd className="pointer-events-none ml-auto hidden rounded border bg-muted px-1.5 font-mono text-[11px] sm:inline">Ctrl K</kbd>
      </Button>
      <CommandDialog open={open} onOpenChange={setOpen} title="Search" description="Go to a page or switch server">
        <CommandInput placeholder="Go to a page or server…" />
        <CommandList>
          <CommandEmpty>No result.</CommandEmpty>
          {NAV.map((group) => {
            const pages = group.items.filter((item) => item.ready);

            return pages.length === 0 ? null : (
              <CommandGroup key={group.label} heading={group.label}>
                {pages.map((item) => (
                  <CommandItem
                    key={item.slug}
                    value={`${group.label} ${item.name}`}
                    onSelect={() => go(`/servers/${guildId}/${item.slug}`)}
                  >
                    <item.icon />
                    {item.name}
                    <span className="ml-auto opacity-50">
                      <CornerDownRight size={16} />
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            );
          })}
          <CommandGroup heading="Servers">
            {servers.map((server) => (
              <CommandItem key={server.id} value={`server ${server.name}`} onSelect={() => go(`/servers/${server.id}/dashboard`)}>
                <Server />
                {server.name}
              </CommandItem>
            ))}
            <CommandItem value="all servers" onSelect={() => go("/servers")}>
              <Server />
              All servers
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
