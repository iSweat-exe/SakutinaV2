import type { ErrorCode } from "@sakutina/activity-protocol";
import { errors } from "@/shared/net/messages.ts";

/** Refusals worded for the wheel; the others read as everywhere else. */
export const ROULETTE_ERRORS: Readonly<Partial<Record<ErrorCode, string>>> = {
  ...errors,
  wrong_phase: "Trop tard : la bille est lancée.",
  seated: "Ta grille est déjà validée.",
  game_closed: "La roulette est fermée sur ce serveur.",
};
