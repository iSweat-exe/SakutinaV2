"use client";

import { useEffect, type ReactNode } from "react";
import { IconSprite } from "@/v2/icon";
import { v2Mono, v2Sans } from "@/v2/fonts";
import { isDark, readPrefs, watchPrefs, writePrefs } from "@/v2/prefs";

/** Root of the public pages (no session): design fonts and icons. The appearance comes from <html> (prefs-script.ts). */
export function PublicRoot({ className, children }: Readonly<{ className: string; children: ReactNode }>) {
  useEffect(() => watchPrefs(), []);

  return (
    <div className={`${className} ${v2Sans.variable} ${v2Mono.variable}`}>
      <IconSprite />
      {children}
    </div>
  );
}

export function toggleTheme() {
  const dark = isDark(readPrefs().theme, window.matchMedia("(prefers-color-scheme: dark)").matches);
  writePrefs({ theme: dark ? "light" : "dark" });
}
