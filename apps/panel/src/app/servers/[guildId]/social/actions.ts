"use server";

import { guildIdOrNotFound } from "@/lib/guild-id";
import { PanelDataError, PanelForbiddenError } from "@/lib/panel-db/errors";
import {
  addSocialGif,
  removeSocialGif,
  resetSocialCounts,
  searchSocialMembers,
  setSocialAction,
  setSocialSettings,
} from "@/lib/panel-db/social/social";
import {
  SOCIAL_ACTIONS,
  gifProblem,
  type Social,
  type SocialActionName,
  type SocialMemberHit,
  type SocialSettings,
} from "@/lib/panel-db/social/social-schema";

/** What every social action answers: the new data, or why not. `message` is ready to show. */
export type SocialResult<T> =
  Readonly<{ ok: true; data: T }> | Readonly<{ ok: false; error: "forbidden" | "invalid" | "unavailable"; message: string }>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MEMBER = /^[0-9A-Za-z_-]{1,32}$/;

const invalid = (message: string): SocialResult<never> => ({ ok: false, error: "invalid", message });
const isAction = (value: unknown): value is SocialActionName => SOCIAL_ACTIONS.includes(value as SocialActionName);

/** What the database says when it refuses a value, in words for the administrator. */
const REASONS: ReadonlyArray<readonly [RegExp, string]> = [
  [/too many gifs/, "This action already has 10 GIFs. Remove one first."],
  [/gif already exists/, "That GIF is already in the list."],
  [/unknown gif/, "That GIF no longer exists. Reload the page."],
  [/invalid url/, "A GIF is an https:// address of 300 characters at most, with no space."],
  [/invalid action/, "That action does not exist."],
  [/invalid member/, "That member id is not valid."],
];

async function run<T>(work: () => Promise<T>): Promise<SocialResult<T>> {
  try {
    return { ok: true, data: await work() };
  } catch (error) {
    if (error instanceof PanelForbiddenError) {
      return { ok: false, error: "forbidden", message: "Your Discord account cannot change this server's social settings." };
    }

    if (error instanceof PanelDataError && /invalid|too many|already exists|unknown gif/.test(error.message)) {
      return invalid(REASONS.find(([pattern]) => pattern.test(error.message))?.[1] ?? "That value is out of range.");
    }

    return { ok: false, error: "unavailable", message: "The change could not be saved right now. Try again in a moment." };
  }
}

/** Saves the module settings (only the given fields change). */
export async function saveSocialSettings(guildId: string, change: Partial<SocialSettings>): Promise<SocialResult<Social>> {
  const id = guildIdOrNotFound(guildId);
  const { enabled, marriageEnabled, customGifsOnly } = change ?? {};
  const values = [enabled, marriageEnabled, customGifsOnly];

  if (values.every((value) => value === undefined) || values.some((value) => value !== undefined && typeof value !== "boolean")) {
    return invalid("That value is out of range.");
  }

  return run(() => setSocialSettings(id, { enabled, marriageEnabled, customGifsOnly }));
}

/** Opens or closes one action. */
export async function changeAction(guildId: string, action: SocialActionName, enabled: boolean): Promise<SocialResult<Social>> {
  const id = guildIdOrNotFound(guildId);

  return isAction(action) && typeof enabled === "boolean"
    ? run(() => setSocialAction(id, action, enabled))
    : invalid("That action does not exist.");
}

/** Adds a GIF to an action. */
export async function addGif(guildId: string, action: SocialActionName, url: string): Promise<SocialResult<Social>> {
  const id = guildIdOrNotFound(guildId);

  if (!isAction(action) || typeof url !== "string") {
    return invalid("That action does not exist.");
  }

  const problem = gifProblem(url);

  return problem ? invalid(problem) : run(() => addSocialGif(id, action, url.trim()));
}

/** Removes a GIF. */
export async function removeGif(guildId: string, gifId: string): Promise<SocialResult<Social>> {
  const id = guildIdOrNotFound(guildId);

  return UUID.test(gifId ?? "") ? run(() => removeSocialGif(id, gifId)) : invalid("That GIF is not valid.");
}

/** Members who received interactions: matching a name (or exact id), or the most pampered when the search is empty. */
export async function findMembers(guildId: string, query: string): Promise<SocialResult<SocialMemberHit[]>> {
  const id = guildIdOrNotFound(guildId);

  return typeof query === "string" && query.length <= 64
    ? run(() => searchSocialMembers(id, query.trim()))
    : invalid("That search is too long.");
}

/**
 * Resets counters. `memberId` and `action` narrow what is reset; with neither, every counter of the server goes: the
 * interface asks for a confirmation first.
 */
export async function resetCounts(
  guildId: string,
  scope: Readonly<{ memberId?: string; action?: SocialActionName }>,
): Promise<SocialResult<Social>> {
  const id = guildIdOrNotFound(guildId);
  const { memberId, action } = scope ?? {};

  if ((memberId !== undefined && !MEMBER.test(memberId)) || (action !== undefined && !isAction(action))) {
    return invalid("That member or action is not valid.");
  }

  return run(() => resetSocialCounts(id, { memberId, action }));
}
