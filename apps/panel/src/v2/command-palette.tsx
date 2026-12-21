"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "./icon";
import type { NavItem } from "./shell";

interface Entry extends NavItem {
  group: string;
}

const MAX_RESULTS = 7;

/** Ctrl K: every sidebar page is reachable. Arrow keys move, Enter opens, Esc closes. Search input is autofocused. */
export function CommandPalette({
  entries,
  onClose,
}: Readonly<{ entries: ReadonlyArray<NavItem & { group: string }>; onClose: () => void }>) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  const results = useMemo<Entry[]>(() => {
    const q = query.trim().toLowerCase();
    const found = q ? entries.filter((e) => e.label.toLowerCase().includes(q) || e.group.toLowerCase().includes(q)) : entries;
    return found.slice(0, MAX_RESULTS);
  }, [entries, query]);

  useEffect(() => {
    input.current?.focus();
  }, []);

  const go = (entry: Entry | undefined) => {
    if (!entry) return;
    onClose();
    router.push(entry.href);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelected((s) => Math.min(s + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelected((s) => Math.max(s - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(results[selected]);
    }
  };

  return (
    <div className="ov" onKeyDown={onKeyDown} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="pal" role="dialog" aria-modal="true" aria-label="Search or jump to a page">
        <div className="pin">
          <Icon name="search" />
          <input
            ref={input}
            value={query}
            placeholder="Jump to a page…"
            aria-label="Search pages"
            onChange={(e) => {
              setQuery(e.target.value);
              setSelected(0);
            }}
          />
          <kbd>Esc</kbd>
        </div>
        <div className="pl" role="listbox">
          {results.length === 0 && <div className="empty">No page matches “{query}”.</div>}
          {results.map((r, i) => (
            <button
              key={r.href}
              type="button"
              role="option"
              aria-selected={i === selected}
              className={`pi${i === selected ? " sel" : ""}`}
              onMouseEnter={() => setSelected(i)}
              onClick={() => go(r)}
            >
              <Icon name={r.icon} />
              <span className="grow">{r.label}</span>
              <small>{r.group}</small>
              <Icon name="enter" className="enter" />
            </button>
          ))}
        </div>
        <div className="pf">
          <span>↑↓ navigate</span>
          <span>↵ open</span>
          <span>Esc close</span>
        </div>
      </div>
    </div>
  );
}
