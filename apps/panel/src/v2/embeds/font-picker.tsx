"use client";

import { useEffect, useMemo, useState } from "react";
import { GOOGLE_FONTS, type FontCategory, type FontFamily } from "@sakutina/embed-design";
import { loadFontNamePreview } from "@/components/dev/embeds/use-google-fonts";
import { FONT_CATEGORIES, searchFonts } from "@/lib/embeds/fonts";
import { Input, Modal } from "@/v2";

function FontRow({ family, selected, onPick }: Readonly<{ family: FontFamily; selected: boolean; onPick: () => void }>) {
  useEffect(() => loadFontNamePreview(family.name), [family.name]);

  return (
    <button type="button" className="opt" aria-pressed={selected} data-testid="font-option" onClick={onPick}>
      <span className="grow">
        <b style={{ fontFamily: `'${family.name}', var(--font-geist), sans-serif`, fontWeight: 500, fontSize: 17 }}>{family.name}</b>
      </span>
      <small className="mono">{family.category}</small>
    </button>
  );
}

/**
 * Searchable list of the whole Google Fonts catalogue (frozen in `packages/embed-design`, no service needed to list it).
 * Only the first matches are drawn, each name in its own font through a tiny stylesheet limited to its letters.
 */
export function FontPicker({
  open,
  onClose,
  current,
  onPick,
}: Readonly<{ open: boolean; onClose: () => void; current: string | undefined; onPick: (family: string | null) => void }>) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<FontCategory | "all">("all");
  const { fonts, total } = useMemo(() => searchFonts(query, category), [query, category]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Choose a font"
      description={`${GOOGLE_FONTS.length} Google Fonts. The bot downloads the ones a design uses the first time it draws them.`}
    >
      <Input
        icon="search"
        data-autofocus
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search fonts"
        aria-label="Search fonts"
        maxLength={60}
      />
      <div className="fcats" role="group" aria-label="Category">
        {FONT_CATEGORIES.map(([value, label]) => (
          <button key={value} type="button" className="vr" aria-pressed={category === value} onClick={() => setCategory(value)}>
            {label}
          </button>
        ))}
      </div>
      <div className="flist" data-testid="font-list">
        <button type="button" className="opt" aria-pressed={current === undefined} onClick={() => onPick(null)}>
          <span className="grow">
            <b style={{ fontFamily: "var(--font-geist), sans-serif", fontWeight: 500, fontSize: 17 }}>Default (Geist)</b>
          </span>
          <small className="mono">bundled</small>
        </button>
        {fonts.map((family) => (
          <FontRow key={family.name} family={family} selected={family.name === current} onPick={() => onPick(family.name)} />
        ))}
        {fonts.length === 0 ? <p className="hint">No font matches “{query}”.</p> : null}
      </div>
      <p className="hint" aria-live="polite">
        {total > fonts.length ? `Showing ${fonts.length} of ${total}: type to narrow down.` : `${total} font${total === 1 ? "" : "s"}.`}
      </p>
    </Modal>
  );
}
