/**
 * Counts work in flight per key and refuses new work past a ceiling, instead of queueing it: a queue behind a slow
 * database only makes every answer later, while a refusal frees the caller at once.
 */
export class InFlightGate {
  private readonly counts = new Map<string, number>();
  private total = 0;

  constructor(
    private readonly perKey: number,
    private readonly overall: number = Number.POSITIVE_INFINITY,
  ) {}

  /** Returns the function to call when the work ends, or `null` when the key or the whole gate is full. */
  enter(key = ""): (() => void) | null {
    const current = this.counts.get(key) ?? 0;

    if (current >= this.perKey || this.total >= this.overall) {
      return null;
    }

    this.counts.set(key, current + 1);
    this.total++;
    let released = false;

    return () => {
      if (released) {
        return;
      }

      released = true;
      this.total--;
      const left = (this.counts.get(key) ?? 1) - 1;

      if (left <= 0) {
        this.counts.delete(key);
      } else {
        this.counts.set(key, left);
      }
    };
  }

  get inFlight(): number {
    return this.total;
  }
}

/**
 * Runs `work`; if it has not finished after `afterMs`, runs `onSlow` once (used to acknowledge a Discord interaction
 * before its 3 s deadline). `onSlow` errors are swallowed: the work itself decides the outcome.
 */
export async function withSlowWatchdog<Result>(
  work: () => Promise<Result>,
  afterMs: number,
  onSlow: () => Promise<unknown>,
): Promise<Result> {
  const timer = setTimeout(() => {
    onSlow().catch(() => undefined);
  }, afterMs);

  try {
    return await work();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * How many guilds a background job handles at once. Below the database pool (10 connections) so a pass over hundreds of
 * guilds never starves the commands, yet enough that a pass stays shorter than its interval.
 */
export const GUILD_JOB_CONCURRENCY = 4;

/**
 * Runs `task` for every item, at most `limit` at a time. A task that throws does not stop the others: the first error is
 * thrown once all have ended. Callers that isolate each item (a failing guild must not block the rest) catch inside `task`.
 */
export async function forEachConcurrent<Item>(items: readonly Item[], limit: number, task: (item: Item) => Promise<void>): Promise<void> {
  const failures: unknown[] = [];
  let next = 0;

  const worker = async () => {
    while (next < items.length) {
      const item = items[next++] as Item;

      try {
        await task(item);
      } catch (error) {
        failures.push(error);
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), items.length) }, worker));

  if (failures.length > 0) {
    throw failures[0];
  }
}
