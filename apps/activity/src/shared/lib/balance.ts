/** What a game view says about the member's wallet: the value and its revision (the server only ever raises it). */
export type RevisedBalance = Readonly<{ you: string; balance: number | null; balanceRev: number }>;

/**
 * A view that arrives with an older revision than the one on screen (a reconnect replaying an old snapshot, a late
 * message) must not move the wallet backwards: the rest of the view is kept, only the balance stays on the newest.
 */
export function keepNewestBalance<T extends RevisedBalance>(shown: T | null, incoming: T): T {
  // Another viewer (a spectator who follows someone else) has its own revisions: nothing to compare.
  if (!shown || shown.you !== incoming.you || incoming.balanceRev >= shown.balanceRev) return incoming;

  return { ...incoming, balance: shown.balance, balanceRev: shown.balanceRev };
}

/**
 * The wallet to display while a win is still hidden behind the turning reels. The server's balance already holds the
 * stake taken and the win paid: showing it minus the hidden win never depends on what was displayed before, so a
 * `/work` or another credit arriving mid-spin is shown at once and nothing can drift.
 */
export function shownWallet(balance: number | null, hiddenWin: number): number {
  return Math.max(0, (balance ?? 0) - Math.max(0, hiddenWin));
}
