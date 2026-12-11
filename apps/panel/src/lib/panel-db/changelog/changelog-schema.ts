/** Shapes returned by `panel_changelog`, `panel_set_changelog` and `panel_my_changelog`, and their validation (no I/O). */

export type ChangelogItem = Readonly<{
  version: string;
  /** Release day, `YYYY-MM-DD`. */
  date: string;
  title: string;
  /** What changed, one sentence each (French, as the bot posts it). */
  items: readonly string[];
  /** When the bot announced it on this server; `null` if it has not (or the page is the member view). */
  postedAt: string | null;
}>;

export type ChangelogChannel = Readonly<{ id: string; name: string; category: string | null }>;

export type ChangelogPage = Readonly<{ page: number; pages: number; total: number; items: readonly ChangelogItem[] }>;

export type Changelog = ChangelogPage & Readonly<{ enabled: boolean; channelId: string | null; textChannels: readonly ChangelogChannel[] }>;

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const textOrNull = (value: unknown): string | null | undefined =>
  value === null || value === undefined ? null : typeof value === "string" ? value : undefined;

function parsePage(value: unknown): ChangelogPage | null {
  if (
    !isObject(value) ||
    !isCount(value.page) ||
    !isCount(value.pages) ||
    !isCount(value.total) ||
    value.page < 1 ||
    value.pages < 1 ||
    !Array.isArray(value.items)
  )
    return null;

  const items: ChangelogItem[] = [];

  for (const row of value.items) {
    if (
      !isObject(row) ||
      typeof row.version !== "string" ||
      typeof row.date !== "string" ||
      typeof row.title !== "string" ||
      !Array.isArray(row.items) ||
      !row.items.every((item) => typeof item === "string")
    )
      return null;

    const postedAt = textOrNull(row.posted_at);

    if (postedAt === undefined) return null;

    items.push({ version: row.version, date: row.date, title: row.title, items: row.items as string[], postedAt });
  }

  return { page: value.page, pages: value.pages, total: value.total, items };
}

/** Validates the JSON of `panel_my_changelog`; `null` for any other shape. */
export const parseMyChangelog = (value: unknown): ChangelogPage | null => parsePage(value);

/** Validates the JSON of `panel_changelog` (and `panel_set_changelog`); `null` for any other shape. */
export function parseChangelog(value: unknown): Changelog | null {
  const page = parsePage(value);

  if (!page || !isObject(value) || typeof value.enabled !== "boolean" || !Array.isArray(value.text_channels)) return null;

  const channelId = textOrNull(value.channel_id);

  if (channelId === undefined) return null;

  const textChannels: ChangelogChannel[] = [];

  for (const row of value.text_channels) {
    if (!isObject(row) || typeof row.id !== "string" || typeof row.name !== "string") return null;

    const category = textOrNull(row.category);

    if (category === undefined) return null;

    textChannels.push({ id: row.id, name: row.name, category });
  }

  return { ...page, enabled: value.enabled, channelId, textChannels };
}
