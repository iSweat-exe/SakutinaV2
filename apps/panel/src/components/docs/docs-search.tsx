"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Search } from "runeicons-react";
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";

export type SearchEntry = Readonly<{ href: string; title: string; page: string }>;

/** The search box of the top bar: opens with Ctrl K, finds pages and headings. */
export function DocsSearch({ entries }: Readonly<{ entries: readonly SearchEntry[] }>) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };

    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-10 w-10 items-center justify-center gap-2 rounded-lg border bg-card px-0 text-sm text-muted-foreground transition-colors hover:text-foreground sm:w-56 sm:justify-start sm:px-3"
      >
        <Search size={16} aria-hidden />
        <span className="hidden flex-1 text-left sm:block">Search</span>
        <kbd className="hidden rounded border bg-muted px-1.5 py-0.5 font-mono text-[10px] sm:block">Ctrl K</kbd>
      </button>
      <CommandDialog open={open} onOpenChange={setOpen} title="Search the documentation" description="Find a page or a section">
        <Command>
          <CommandInput placeholder="Search the documentation…" />
          <CommandList>
            <CommandEmpty>Nothing found.</CommandEmpty>
            <CommandGroup>
              {entries.map((entry) => (
                <CommandItem
                  key={entry.href}
                  value={`${entry.page} ${entry.title}`}
                  onSelect={() => {
                    setOpen(false);
                    router.push(entry.href);
                  }}
                >
                  <span className="flex-1">{entry.title}</span>
                  <span className="text-xs text-muted-foreground">{entry.page}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}
