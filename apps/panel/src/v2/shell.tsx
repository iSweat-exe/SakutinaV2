"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CommandPalette } from "./command-palette";
import { Icon, type IconName } from "./icon";
import { toggleV2Theme } from "./root";

export interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  /** The area is locked for this administrator: shown dimmed with a lock, not a link (the database refuses its data anyway). */
  locked?: boolean;
  /** Active only on this exact path: for an overview whose href is the prefix of every other page. */
  exact?: boolean;
}
export interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}
export interface ShellNav {
  /** Pinned above the groups (the Dashboard). */
  top: NavItem[];
  groups: NavGroup[];
  /** Below the separator (Modules, Developer panel / Back to client panel). */
  bottom: NavItem[];
}
export interface ServerChoice {
  id: string;
  name: string;
  subtitle: string;
  initials: string;
  /** Server picture; the initials show when there is none. */
  iconUrl?: string;
  href: string;
}
export interface ShellUser {
  name: string;
  role: string;
  avatarUrl?: string;
}

const isActive = (pathname: string, { href, exact }: Pick<NavItem, "href" | "exact">) =>
  pathname === href || (!exact && pathname.startsWith(`${href}/`));

/**
 * The one shell of the panel (client and dev): `272px | 1fr` grid, sticky sidebar on --bg, a single rounded sheet on the
 * right, a drawer plus top bar under 900 px, and the Ctrl K palette. Routing stays with the caller: items are plain hrefs.
 */
export function Shell({
  nav,
  brand,
  servers,
  currentServerId,
  allServersHref,
  user,
  signOutAction,
  children,
}: Readonly<{
  nav: ShellNav;
  brand: { name: string; version?: string; tag?: string };
  servers?: readonly ServerChoice[];
  currentServerId?: string;
  allServersHref?: string;
  user?: ShellUser;
  /** Route that signs out when POSTed (`/auth/signout`). */
  signOutAction?: string;
  children: ReactNode;
}>) {
  const pathname = usePathname();
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);
  const [serverMenu, setServerMenu] = useState(false);
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const [openedFor, setOpenedFor] = useState(pathname);

  // Navigating closes the drawer and the menus; state is reset while rendering, not in an effect.
  if (openedFor !== pathname) {
    setOpenedFor(pathname);
    setDrawer(false);
    setServerMenu(false);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const entries = useMemo(
    () => [
      ...nav.top.filter((i) => !i.locked).map((i) => ({ ...i, group: "Overview" })),
      ...nav.groups.flatMap((g) => g.items.filter((i) => !i.locked).map((i) => ({ ...i, group: g.label }))),
      ...nav.bottom.filter((i) => !i.locked).map((i) => ({ ...i, group: "More" })),
    ],
    [nav],
  );

  const current = servers?.find((s) => s.id === currentServerId);
  const groupOpen = (g: NavGroup) => toggled[g.id] ?? g.items.some((i) => isActive(pathname, i));

  return (
    <div className="shell">
      <aside className={`side${drawer ? " open" : ""}`} aria-label="Main navigation">
        <div className="brand">
          <span className="mark">
            <Icon name="sparkle" size={17} />
          </span>
          <span className="bname">
            {brand.name}
            {brand.tag && <span className="ver">{brand.tag}</span>}
            {brand.version && <small className="ver">{brand.version}</small>}
          </span>
        </div>

        {current && servers && (
          <div style={{ position: "relative" }}>
            <button
              type="button"
              className="srv"
              aria-haspopup="listbox"
              aria-expanded={serverMenu}
              onClick={() => setServerMenu((o) => !o)}
            >
              <ServerPicture server={current} />
              <span className="grow">
                <b>{current.name}</b>
                <small>{current.subtitle}</small>
              </span>
              <Icon name="sel" />
            </button>
            {serverMenu && (
              <>
                <button className="menu-bd" aria-label="Close server list" tabIndex={-1} onClick={() => setServerMenu(false)} />
                <div className="menu" role="listbox" aria-label="Servers">
                  <div className="lbl">Switch server</div>
                  {servers.map((s) => (
                    <Link key={s.id} href={s.href} className="opt" role="option" aria-selected={s.id === currentServerId}>
                      <ServerPicture server={s} />
                      <span className="grow">
                        <b>{s.name}</b>
                        <small>{s.subtitle}</small>
                      </span>
                      {s.id === currentServerId && <Icon name="check" className="tick" />}
                    </Link>
                  ))}
                  {allServersHref && (
                    <>
                      <div className="sep" />
                      <Link href={allServersHref} className="opt">
                        <span className="grow">
                          <b>All servers</b>
                        </span>
                        <Icon name="right" />
                      </Link>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        <SlimScroll pathname={pathname}>
          <nav className="navs">
            {nav.top.map((i) => (
              <NavLink key={i.href} item={i} active={isActive(pathname, i)} />
            ))}
            {nav.groups.map((g) => {
              const open = groupOpen(g);
              return (
                <div key={g.id} style={{ marginTop: 8 }}>
                  <button type="button" className="gh" aria-expanded={open} onClick={() => setToggled((t) => ({ ...t, [g.id]: !open }))}>
                    <span className="grow">{g.label}</span>
                    <span className="ct">{g.items.length}</span>
                    <Icon name="down" className="chev" />
                  </button>
                  <div className={`gwrap${open ? " open" : ""}`}>
                    <div className="gl">
                      {g.items.map((i, n) => (
                        <NavLink key={i.href} item={i} active={isActive(pathname, i)} index={n} tabbable={open} />
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
            {nav.bottom.length > 0 && <div className="sep" style={{ margin: "12px 4px 8px" }} />}
            {nav.bottom.map((i) => (
              <NavLink key={i.href} item={i} active={isActive(pathname, i)} />
            ))}
          </nav>
        </SlimScroll>

        <div className="me">
          <span className="av">
            {user?.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- Discord CDN avatar, size fixed by the tile
              <img src={user.avatarUrl} alt="" />
            ) : (
              (user?.name ?? "?").slice(0, 2).toUpperCase()
            )}
          </span>
          <span className="grow">
            <b>{user?.name ?? "Signed out"}</b>
            <small>{user?.role}</small>
          </span>
          <button type="button" className="icb" aria-label="Toggle theme" onClick={toggleV2Theme}>
            <Icon name="sparkle" />
          </button>
          {signOutAction && (
            <form action={signOutAction} method="post">
              <button type="submit" className="icb" aria-label="Log out">
                <Icon name="logout" />
              </button>
            </form>
          )}
        </div>
      </aside>

      {drawer && <button className="scrim" aria-label="Close menu" tabIndex={-1} onClick={() => setDrawer(false)} />}

      <main className="sheet">
        <div className="mbar">
          <button type="button" className="icb" aria-label="Open menu" onClick={() => setDrawer(true)}>
            <Icon name="menu" />
          </button>
          <span style={{ fontWeight: 650, letterSpacing: "-.02em" }}>{brand.name}</span>
          <button type="button" className="icb" aria-label="Search" onClick={() => setPalette(true)}>
            <Icon name="search" />
          </button>
        </div>
        <div className="in">{children}</div>
      </main>

      {palette && <CommandPalette entries={entries} onClose={() => setPalette(false)} />}
    </div>
  );
}

/** Search trigger for the page header (`Ctrl K`); the shell owns the palette, this only dispatches the shortcut. */
export function SearchButton() {
  return (
    <button
      type="button"
      className="search"
      onClick={() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true }))}
    >
      <Icon name="search" />
      <span>Search or jump to…</span>
      <kbd>Ctrl K</kbd>
    </button>
  );
}

function ServerPicture({ server }: Readonly<{ server: ServerChoice }>) {
  return (
    <span className="av">
      {server.iconUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- Discord CDN icon, size fixed by the tile
        <img src={server.iconUrl} alt="" />
      ) : (
        server.initials
      )}
    </span>
  );
}

function NavLink({
  item,
  active,
  index,
  tabbable = true,
}: Readonly<{ item: NavItem; active: boolean; index?: number; tabbable?: boolean }>) {
  return (
    <Link
      href={item.href}
      className={`nav${active ? " on" : ""}`}
      aria-current={active ? "page" : undefined}
      tabIndex={tabbable ? undefined : -1}
      style={index === undefined ? undefined : { ["--i" as string]: index }}
    >
      <Icon name={item.icon} />
      {item.label}
    </Link>
  );
}

/** The sidebar list scrolls inside the sidebar with a slim thumb that only shows while scrolling; brand and footer stay pinned. */
function SlimScroll({ pathname, children }: Readonly<{ pathname: string; children: ReactNode }>) {
  const box = useRef<HTMLDivElement>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [thumb, setThumb] = useState({ h: 0, t: 0, on: false });

  const measure = useCallback((show: boolean) => {
    const el = box.current;
    if (!el) return;
    const ratio = el.clientHeight / el.scrollHeight;
    if (ratio >= 1) {
      setThumb((p) => (p.h === 0 && !p.on ? p : { h: 0, t: 0, on: false }));
      return;
    }
    const h = Math.max(28, el.clientHeight * ratio);
    const t = (el.scrollTop / (el.scrollHeight - el.clientHeight)) * (el.clientHeight - h);
    setThumb({ h, t, on: show });
    if (show) {
      clearTimeout(hideTimer.current);
      hideTimer.current = setTimeout(() => setThumb((p) => ({ ...p, on: false })), 900);
    }
  }, []);

  useEffect(() => () => clearTimeout(hideTimer.current), []);

  // After a navigation the active item is brought into view.
  useEffect(() => {
    box.current?.querySelector<HTMLElement>("[aria-current=page]")?.scrollIntoView({ block: "nearest" });
  }, [pathname]);

  return (
    <div className={`nvw${thumb.on ? " on" : ""}`}>
      <div ref={box} className="nvs" onScroll={() => measure(true)} onMouseEnter={() => measure(true)}>
        {children}
      </div>
      <div className="sbt" aria-hidden="true" style={{ height: thumb.h, transform: `translateY(${thumb.t}px)` }} />
    </div>
  );
}
