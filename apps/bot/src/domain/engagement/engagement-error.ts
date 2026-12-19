export type EngagementErrorCode =
  | "invalid_birthday"
  | "sticky_limit"
  | "sticky_missing"
  | "invalid_emoji"
  | "invalid_threshold"
  | "giveaway_limit"
  | "giveaway_duration"
  | "giveaway_winners"
  | "giveaway_prize"
  | "giveaway_coins_cap"
  | "giveaway_not_found"
  | "giveaway_closed"
  | "giveaway_still_open"
  | "giveaway_coins_reroll"
  | "no_entrants"
  | "role_required";

export class EngagementError extends Error {
  constructor(
    readonly code: EngagementErrorCode,
    readonly detail?: number,
  ) {
    super(code);
    this.name = "EngagementError";
  }
}
