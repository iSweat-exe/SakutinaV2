"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { v2Mono, v2Sans } from "./fonts";
import { installHoldToConfirm } from "./hold";
import { IconSprite } from "./icon";
import { isDark, readPrefs, watchPrefs, writePrefs } from "./prefs";
import { ToastProvider } from "./toast";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/primitives.css";
import "./styles/components.css";
import "./styles/automation.css";
import "./styles/embeds.css";
import "./styles/workflow.css";
import "./styles/pages.css";
import "./styles/client.css";
import "./styles/dev.css";
import "./styles/community.css";
import "./styles/polish.css";
import "./styles/economy.css";
import "./styles/settings.css";

/** Runs before first paint: copies onto the V2 root what the root layout's script put on <html> (prefs-script.ts). */
const MIRROR_SCRIPT = `(function(){var e=document.currentScript.parentElement,h=document.documentElement;e.dataset.theme=h.classList.contains("dark")?"dark":"light";e.dataset.tint=h.dataset.tint||"green";e.dataset.size=h.dataset.size||"m";e.dataset.motion=h.dataset.motion||"on"})()`;

/**
 * Root of every V2 screen: scopes the tokens (`.v2`), loads the fonts, mounts the icon sprite and the toasts.
 * `panel="dev"` swaps the accent only. The appearance is mirrored from <html> without a React state, so changing it
 * never re-renders the page.
 */
export function V2Root({ panel = "client", children }: Readonly<{ panel?: "client" | "dev"; children: ReactNode }>) {
  const ref = useRef<HTMLDivElement>(null);

  // A layout effect: a root mounted by a client navigation (no inline script) must be themed before it is painted.
  useLayoutEffect(() => {
    const html = document.documentElement;
    const sync = () => {
      const data = ref.current?.dataset;
      if (!data) return;
      data.theme = html.classList.contains("dark") ? "dark" : "light";
      data.tint = html.dataset.tint ?? "green";
      data.size = html.dataset.size ?? "m";
      data.motion = html.dataset.motion ?? "on";
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(html, { attributes: true, attributeFilter: ["class", "data-tint", "data-size", "data-motion"] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => watchPrefs(), []);
  useEffect(() => installHoldToConfirm(), []);

  return (
    <div ref={ref} className={`v2 app ${panel === "dev" ? "dev " : ""}${v2Sans.variable} ${v2Mono.variable}`} suppressHydrationWarning>
      <script dangerouslySetInnerHTML={{ __html: MIRROR_SCRIPT }} />
      <IconSprite />
      <ToastProvider>{children}</ToastProvider>
    </div>
  );
}

/** Flips light/dark from what is on screen and remembers it. */
export function toggleV2Theme() {
  const dark = isDark(readPrefs().theme, window.matchMedia("(prefers-color-scheme: dark)").matches);
  writePrefs({ theme: dark ? "light" : "dark" });
}
