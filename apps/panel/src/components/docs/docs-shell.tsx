"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Fragment, Suspense, useEffect, useState, type ReactNode } from "react";
import { Icon } from "@/v2/icon";
import { PublicRoot } from "@/components/public/public-root";
import "@/components/public/docs.css";

export type NavGroup = Readonly<{ label: string; pages: ReadonlyArray<Readonly<{ href: string; title: string }>> }>;
export type SearchEntry = Readonly<{ href: string; label: string; group: string }>;

function Palette({ entries, close }: Readonly<{ entries: readonly SearchEntry[]; close: () => void }>) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const needle = query.trim().toLowerCase();
  const found = entries.filter((entry) => !needle || entry.label.toLowerCase().includes(needle)).slice(0, 8);
  const current = Math.min(selected, Math.max(0, found.length - 1));
  const go = (href: string) => {
    close();
    router.push(href);
  };

  return (
    <div className="ov" onClick={close}>
      <div className="pal" role="dialog" aria-modal="true" aria-label="Search" onClick={(event) => event.stopPropagation()}>
        <label className="find">
          <Icon name="search" />
          <span className="sr">Search</span>
          <input
            type="text"
            autoFocus
            placeholder="Search pages and commands…"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setSelected(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                const length = found.length || 1;
                setSelected((current + (event.key === "ArrowDown" ? 1 : length - 1)) % length);
              } else if (event.key === "Enter" && found[current]) {
                event.preventDefault();
                go(found[current].href);
              }
            }}
          />
          <kbd>Esc</kbd>
        </label>
        <div className="pl">
          {found.map((entry, i) => (
            <button key={entry.href + entry.label} type="button" className={i === current ? "pi on" : "pi"} onClick={() => go(entry.href)}>
              <span>{entry.label}</span>
              <small>{entry.group}</small>
            </button>
          ))}
          {found.length === 0 && <div className="none">Nothing matches “{query}”.</div>}
        </div>
      </div>
    </div>
  );
}

function SideLinks({ groups, close }: Readonly<{ groups: readonly NavGroup[]; close: () => void }>) {
  const pathname = usePathname();

  return groups.map((group) => (
    <Fragment key={group.label}>
      <h3>{group.label}</h3>
      {group.pages.map((page) => (
        <Link key={page.href} href={page.href} className="nv" aria-current={pathname === page.href ? "page" : undefined} onClick={close}>
          {page.title}
        </Link>
      ))}
    </Fragment>
  ));
}

/** Top bar, menu (a drawer on phones) and search of the documentation and legal pages. */
export function DocsShell({
  groups,
  entries,
  children,
}: Readonly<{ groups: readonly NavGroup[]; entries: readonly SearchEntry[]; children: ReactNode }>) {
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearch(true);
      } else if (event.key === "Escape") {
        setSearch(false);
        setMenu(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <PublicRoot className="dcs">
      <header className="top">
        <button type="button" className="burger" aria-label="Open menu" onClick={() => setMenu(true)}>
          <Icon name="menu" />
        </button>
        <Link className="brand" href="/">
          <span className="mark">
            <Icon name="sparkle" />
          </span>
          <span className="nm">Sakutina</span>
          <small>Docs</small>
        </Link>
        <button type="button" className="sbtn" onClick={() => setSearch(true)}>
          <Icon name="search" />
          <span className="l">Search pages and commands</span>
          <span className="s">Search</span>
          <kbd>Ctrl K</kbd>
        </button>
        <Link className="dash" href="/servers" aria-label="Dashboard">
          <span className="tx">Dashboard</span>
          <Icon name="right" />
        </Link>
      </header>
      <button type="button" className={menu ? "scrim open" : "scrim"} aria-label="Close menu" onClick={() => setMenu(false)} />
      <div className="frame">
        <nav className={menu ? "side open" : "side"} aria-label="Documentation">
          <Suspense fallback={null}>
            <SideLinks groups={groups} close={() => setMenu(false)} />
          </Suspense>
        </nav>
        {children}
      </div>
      {search && <Palette entries={entries} close={() => setSearch(false)} />}
    </PublicRoot>
  );
}
