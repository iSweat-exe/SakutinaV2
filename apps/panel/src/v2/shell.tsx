"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CommandPalette } from "./command-palette";
import { Icon, type IconName } from "./icon";
import { PageIconContext } from "./page-icon";
import { useIsDark } from "./prefs";
import { toggleV2Theme } from "./root";
import { SettingsDialog } from "./settings";

export interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  /** The area is locked for this administrator: shown dimmed with a lock, not a link (the database refuses its data anyway). */
  locked?: boolean;
  /** Active only on this exact path: for an overview whose href is the prefix of every other page. */
  exact?: boolean;
  /** The group named beside a footer entry in the palette (the others take their sidebar group). */
  group?: string;
}
export interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
  /** Starts open. Otherwise the group of the current page does, or the first one on a page outside the groups. */
  defaultOpen?: boolean;
}
export interface ShellNav {
  /** Pinned above the groups (the Dashboard). */
  top: NavItem[];
  groups: NavGroup[];
  /** In the footer, above Settings (Modules, Developer panel / Back to client panel). */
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
  /** `version` renders its own `<small className="ver">` line. */
  brand: { name: string; icon?: IconName; version?: ReactNode; tag?: string };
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
  const [settings, setSettings] = useState(false);
  const dark = useIsDark();
  const themeLabel = dark ? "Switch to light theme" : "Switch to dark theme";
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
      } else if (e.key === "Escape" && !e.defaultPrevented) {
        setServerMenu(false);
        setDrawer(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const entries = useMemo(
    () =>
      [
        ...nav.top.map((i) => ({ ...i, group: "Overview" })),
        ...nav.bottom.map((i) => ({ ...i, group: i.group ?? "More" })),
        ...nav.groups.flatMap((g) => g.items.map((i) => ({ ...i, group: g.label }))),
      ].filter((i) => !i.locked),
    [nav],
  );

  // The longest matching entry wins: a sub-page takes the icon of the closest page above it.
  const pageIcon =
    [...nav.top, ...nav.bottom, ...nav.groups.flatMap((g) => g.items)]
      .filter((i) => isActive(pathname, i))
      .sort((a, b) => b.href.length - a.href.length)[0]?.icon ?? null;

  const current = servers?.find((s) => s.id === currentServerId);
  const activeGroup = nav.groups.find((g) => g.items.some((i) => isActive(pathname, i))) ?? nav.groups[0];
  const groupOpen = (g: NavGroup) => toggled[g.id] ?? (g.defaultOpen || g === activeGroup);

  return (
    <div className="shell">
      <aside className={`side${drawer ? " open" : ""}`} aria-label="Main navigation">
        <div className="brand">
          <span className="mark">
            <Icon name={brand.icon ?? "sparkle"} size={17} />
          </span>
          <span className="bname">
            <span>
              {brand.name}
              {brand.tag && <span className="devtag">{brand.tag}</span>}
            </span>
            {brand.version}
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
                    <span className="ct" style={{ opacity: open ? 0 : 1 }}>
                      {g.items.length}
                    </span>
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
          </nav>
        </SlimScroll>

        <nav className="sfoot" aria-label="Panel">
          {nav.bottom.map((i) => (
            <NavLink key={i.href} item={i} active={isActive(pathname, i)} />
          ))}
          <button
            type="button"
            className={`nav${settings ? " open" : ""}`}
            aria-haspopup="dialog"
            onClick={() => {
              setDrawer(false);
              setSettings(true);
            }}
          >
            <Icon name="gear" />
            Settings
          </button>
        </nav>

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
          <button type="button" className="icb thm" aria-label={themeLabel} title={themeLabel} onClick={toggleV2Theme}>
            <Icon name="sun" className="t-sun" />
            <Icon name="moon" className="t-moon" />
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
          <span className="brand" style={{ padding: 0 }}>
            <span className="mark" style={{ width: 26, height: 26, borderRadius: 8 }}>
              <Icon name={brand.icon ?? "sparkle"} size={15} />
            </span>
            {brand.name}
            {brand.tag && <span className="devtag">{brand.tag}</span>}
          </span>
          <button type="button" className="icb" aria-label="Search" onClick={() => setPalette(true)}>
            <Icon name="search" />
          </button>
        </div>
        <div className="in">
          <PageIconContext value={pageIcon}>{children}</PageIconContext>
        </div>
      </main>

      {palette && <CommandPalette entries={entries} onClose={() => setPalette(false)} />}
      {settings && <SettingsDialog onClose={() => setSettings(false)} />}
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

const FADE = 14;

/** The sidebar list scrolls inside the sidebar with a slim thumb that only shows while in use; brand and footer stay pinned. */
function SlimScroll({ pathname, children }: Readonly<{ pathname: string; children: ReactNode }>) {
  const box = useRef<HTMLDivElement>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hovered = useRef(false);
  // `top` and `bottom` are how far the list fades out at each end: only where there is more to scroll to.
  const [view, setView] = useState({ h: 0, t: 0, top: 0, bottom: 0, on: false });

  const measure = useCallback((show: boolean) => {
    const el = box.current;
    if (!el) return;
    const rest = el.scrollHeight - el.clientHeight;
    const can = rest > 1;
    const h = can ? Math.max(28, (el.clientHeight * el.clientHeight) / el.scrollHeight) : 0;
    setView({
      h,
      t: can ? (el.scrollTop / rest) * (el.clientHeight - h) : 0,
      top: Math.min(FADE, el.scrollTop),
      bottom: can ? Math.min(FADE, Math.max(0, rest - el.scrollTop)) : 0,
      on: show && can,
    });
    clearTimeout(hideTimer.current);
    if (show) {
      hideTimer.current = setTimeout(() => {
        if (!hovered.current) setView((p) => ({ ...p, on: false }));
      }, 900);
    }
  }, []);

  useEffect(() => () => clearTimeout(hideTimer.current), []);

  // The list grows and shrinks as groups open: keep the fade in step.
  useEffect(() => {
    const el = box.current;
    if (!el?.firstElementChild) return;
    const observer = new ResizeObserver(() => measure(false));
    observer.observe(el);
    observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, [measure]);

  // After a navigation the active item is brought into view.
  useEffect(() => {
    box.current?.querySelector<HTMLElement>("[aria-current=page]")?.scrollIntoView({ block: "nearest" });
  }, [pathname]);

  const mask = `linear-gradient(to bottom, transparent 0, #000 ${view.top}px, #000 calc(100% - ${view.bottom}px), transparent 100%)`;

  return (
    <div
      className={`nvw${view.on ? " on" : ""}`}
      onMouseEnter={() => {
        hovered.current = true;
        measure(true);
      }}
      onMouseLeave={() => {
        hovered.current = false;
        measure(true);
      }}
    >
      <div ref={box} className="nvs" style={{ maskImage: mask, WebkitMaskImage: mask }} onScroll={() => measure(true)}>
        {children}
      </div>
      <div className="sbt" aria-hidden="true" style={{ height: view.h, transform: `translateY(${view.t}px)` }} />
    </div>
  );
}
