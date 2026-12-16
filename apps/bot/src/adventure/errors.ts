import type { AdventureErrorCode, AdventureErrorDetails, AdventureFailure } from "@sakutina/activity-protocol";
import { EconomyError, type EconomyErrorCode } from "@/domain/economy/economy-error.ts";
import { ProfessionError, type ProfessionErrorCode } from "@/domain/professions/profession-error.ts";
import { ShopError, type ShopErrorCode } from "@/domain/shop/shop-error.ts";

/** A refusal of the Adventure layer itself (not of a domain service). */
export class AdventureError extends Error {
  constructor(
    readonly code: Extract<AdventureErrorCode, "bad_request" | "unavailable" | "cast_elsewhere">,
    readonly details: AdventureErrorDetails = {},
  ) {
    super(code);
    this.name = "AdventureError";
  }
}

// The protocol cannot import the bot: these checks fail to compile when a domain error code is missing from it.
type Covered = EconomyErrorCode | ProfessionErrorCode | ShopErrorCode;
const covered: Covered extends AdventureErrorCode ? true : never = true;

void covered;

/** A refusal expected from the rules (nothing was written): the answer the interface turns into a sentence. `null` for a real failure. */
export function failureOf(error: unknown): AdventureFailure | null {
  if (error instanceof EconomyError) {
    return {
      ok: false,
      error: error.code,
      details: {
        remainingMs: error.details.remainingMs,
        available: error.details.available,
        min: error.details.min,
        max: error.details.max,
        shares: error.details.shares,
      },
    };
  }

  if (error instanceof ProfessionError) {
    return {
      ok: false,
      error: error.code,
      details: {
        remainingMs: error.details.remainingMs,
        level: error.details.level,
        available: error.details.available,
        max: error.details.max,
      },
    };
  }

  if (error instanceof ShopError) {
    return { ok: false, error: error.code, details: { available: error.details.available, max: error.details.max } };
  }

  if (error instanceof AdventureError) {
    return { ok: false, error: error.code, details: error.details };
  }

  return null;
}
