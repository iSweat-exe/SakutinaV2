"use server";

import { guildIdOrNotFound } from "@/lib/guild-id";
import { setCasinoGame } from "@/lib/panel-db/casino/casino";
import { GAMES, type Casino, type GameName } from "@/lib/panel-db/casino/casino-schema";
import { PanelDataError, PanelForbiddenError } from "@/lib/panel-db/errors";

export type SaveGameResult =
  | Readonly<{ ok: true; casino: Casino }>
  | Readonly<{ ok: false; error: "forbidden" | "invalid" | "unavailable" }>;

/**
 * Opens or closes one game . The server action runs with the signed-in user's session:
 * the database decides whether they manage this server; this only refuses malformed input early.
 */
export async function saveCasinoGame(
  guildId: string,
  game: GameName,
  change: Readonly<{ enabled: boolean }>,
): Promise<SaveGameResult> {
  const id = guildIdOrNotFound(guildId);
  const { enabled } = change ?? {};

  if (!GAMES.includes(game) || typeof enabled !== "boolean") {
    return { ok: false, error: "invalid" };
  }

  try {
    return { ok: true, casino: await setCasinoGame(id, game, { enabled }) };
  } catch (error) {
    if (error instanceof PanelForbiddenError) {
      return { ok: false, error: "forbidden" };
    }

    return { ok: false, error: error instanceof PanelDataError && /invalid/.test(error.message) ? "invalid" : "unavailable" };
  }
}
