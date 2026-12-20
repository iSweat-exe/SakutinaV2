"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { v2Mono, v2Sans } from "./fonts";
import { IconSprite } from "./icon";
import { ToastProvider } from "./toast";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/primitives.css";
import "./styles/components.css";
import "./styles/automation.css";
import "./styles/embeds.css";
import "./styles/workflow.css";
import "./styles/pages.css";

/** Runs before first paint: V2 follows the `dark` class the current panel already puts on <html> (key `sakutina-theme`). */
const THEME_SCRIPT = `(function(){var e=document.currentScript.parentElement;e.dataset.theme=document.documentElement.classList.contains("dark")?"dark":"light"})()`;

/**
 * Root of every V2 screen: scopes the tokens (`.v2`), loads the fonts, mounts the icon sprite and the toasts.
 * `panel="dev"` swaps the accent only. Theme changes are mirrored from <html> without a React state, so toggling
 * never re-renders the page.
 */
export function V2Root({ panel = "client", children }: Readonly<{ panel?: "client" | "dev"; children: ReactNode }>) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const html = document.documentElement;
    const sync = () => {
      if (ref.current) ref.current.dataset.theme = html.classList.contains("dark") ? "dark" : "light";
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(html, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className={`v2 app ${panel === "dev" ? "dev " : ""}${v2Sans.variable} ${v2Mono.variable}`} suppressHydrationWarning>
      <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      <IconSprite />
      <ToastProvider>{children}</ToastProvider>
    </div>
  );
}

/** Flips light/dark for V2 and remembers it, exactly like the current panel's toggle (same storage key and class). */
export function toggleV2Theme() {
  const html = document.documentElement;
  const dark = html.classList.toggle("dark");
  try {
    localStorage.setItem("sakutina-theme", dark ? "dark" : "light");
  } catch {
    // Storage refused: the theme holds for this page only.
  }
}
