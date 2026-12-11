import { readJson, writeJson } from "@/shared/lib/storage.ts";

const KEY = "sakutina.seen-version";

/** The last release the player closed the « Quoi de neuf ? » window on (this browser only, like the settings). */
export const readSeenVersion = (): string | null => {
  const stored = (readJson(KEY) as { version?: unknown }).version;

  return typeof stored === "string" ? stored : null;
};

export const writeSeenVersion = (version: string): void => writeJson(KEY, { version });
