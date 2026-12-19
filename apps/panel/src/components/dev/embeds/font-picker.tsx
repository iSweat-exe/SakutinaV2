"use client";

import { useEffect, useMemo, useState } from "react";
import { Search } from "runeicons-react";
import { GOOGLE_FONTS, type FontCategory, type FontFamily } from "@sakutina/embed-design";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { FONT_CATEGORIES, searchFonts } from "@/lib/embeds/fonts";
import { loadFontNamePreview } from "./use-google-fonts";

function FontRow({ family, selected, onPick }: Readonly<{ family: FontFamily; selected: boolean; onPick: () => void }>) {
  useEffect(() => loadFontNamePreview(family.name), [family.name]);

  return (
    <li>
      <button
        type="button"
        onClick={onPick}
        aria-pressed={selected}
        data-testid="font-option"
        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 py-1.5 text-left hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none aria-pressed:bg-accent"
      >
        <span className="truncate text-lg" style={{ fontFamily: `'${family.name}', var(--font-geist), sans-serif` }}>
          {family.name}
        </span>
        <span className="shrink-0 text-xs text-muted-foreground">{family.category}</span>
      </button>
    </li>
  );
}

/**
 * Searchable list of the whole Google Fonts catalogue (frozen in `packages/embed-design`, no service needed to list it).
 * Only the first matches are drawn, each name in its own font through a tiny stylesheet limited to its letters.
 */
export function FontPicker({
  open,
  onOpenChange,
  current,
  onPick,
}: Readonly<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  current: string | undefined;
  onPick: (family: string | null) => void;
}>) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<FontCategory | "all">("all");
  const { fonts, total } = useMemo(() => searchFonts(query, category), [query, category]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85svh] flex-col gap-3 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Choose a font</DialogTitle>
          <DialogDescription>
            {GOOGLE_FONTS.length} Google Fonts. The bot downloads the ones a design uses the first time it draws them.
          </DialogDescription>
        </DialogHeader>
        <div className="relative">
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground">
            <Search size={14} />
          </span>
          <Input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search fonts"
            aria-label="Search fonts"
            maxLength={60}
            className="h-10 pl-9"
          />
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Category">
          {FONT_CATEGORIES.map(([value, label]) => (
            <Button
              key={value}
              type="button"
              size="sm"
              variant={category === value ? "default" : "outline"}
              className="min-h-9 pointer-coarse:min-h-10"
              aria-pressed={category === value}
              onClick={() => setCategory(value)}
            >
              {label}
            </Button>
          ))}
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto" data-testid="font-list">
          <li>
            <button
              type="button"
              onClick={() => onPick(null)}
              aria-pressed={current === undefined}
              className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 py-1.5 text-left hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none aria-pressed:bg-accent"
            >
              <span style={{ fontFamily: "var(--font-geist), sans-serif" }} className="text-lg">
                Default (Geist)
              </span>
              <span className="text-xs text-muted-foreground">bundled</span>
            </button>
          </li>
          {fonts.map((family) => (
            <FontRow key={family.name} family={family} selected={family.name === current} onPick={() => onPick(family.name)} />
          ))}
          {fonts.length === 0 ? <li className="px-3 py-6 text-center text-sm text-muted-foreground">No font matches “{query}”.</li> : null}
        </ul>
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {total > fonts.length ? `Showing ${fonts.length} of ${total}: type to narrow down.` : `${total} font${total === 1 ? "" : "s"}.`}
        </p>
      </DialogContent>
    </Dialog>
  );
}
