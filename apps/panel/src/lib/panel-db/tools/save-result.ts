import { PanelDataError, PanelForbiddenError } from "../errors";

export type SaveResult = Readonly<{ ok: true }> | Readonly<{ ok: false; error: "forbidden" | "invalid" | "unavailable"; message: string }>;

/** What a save action tells the form: the database refusing a value is shown as such, anything else as a retry. */
export function failureOf(error: unknown): SaveResult {
  if (error instanceof PanelForbiddenError) {
    return { ok: false, error: "forbidden", message: "Your Discord account cannot change this server's settings." };
  }

  if (error instanceof PanelDataError && /invalid|required|too many|duplicate|unknown/.test(error.message)) {
    return { ok: false, error: "invalid", message: "The bot refused one of the values. Check the fields and try again." };
  }

  return { ok: false, error: "unavailable", message: "The change could not be saved right now. Try again in a moment." };
}

export const DISCORD_ID = /^[0-9A-Za-z_-]{1,32}$/;
export const isDiscordId = (value: unknown): value is string => typeof value === "string" && DISCORD_ID.test(value);
export const isIdOrNull = (value: unknown): value is string | null => value === null || isDiscordId(value);
export const isIdList = (value: unknown, max: number): value is string[] =>
  Array.isArray(value) && value.length <= max && value.every(isDiscordId);
export const isText = (value: unknown, min: number, max: number): value is string =>
  typeof value === "string" && value.trim().length >= min && value.trim().length <= max;
