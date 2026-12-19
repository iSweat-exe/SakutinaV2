/** How long a finished game message stays readable before the bot removes it. */
export const FINISHED_MESSAGE_TTL_MS = 60_000;

/** Upper bound of pending removals: beyond it the message is removed at once instead of growing memory. */
const MAX_PENDING = 2_000;

let pending = 0;

/**
 * Removes a message that has no interaction left (a finished fishing cast, for instance) after `delayMs`.
 * Best effort: a message already deleted, or a failure, is ignored; a restart forgets pending removals.
 */
export function removeLater(remove: () => Promise<unknown>, delayMs: number = FINISHED_MESSAGE_TTL_MS): void {
  const run = () => void remove().catch(() => undefined);

  if (pending >= MAX_PENDING) {
    run();

    return;
  }

  pending += 1;
  setTimeout(() => {
    pending -= 1;
    run();
  }, delayMs).unref();
}

/** Pending removals, for tests. */
export const pendingRemovals = () => pending;
