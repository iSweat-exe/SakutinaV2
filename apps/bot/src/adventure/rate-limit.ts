/** A token bucket per key: `capacity` actions at once, refilled at `perSecond`. */
export class RateLimiter {
  private readonly buckets = new Map<string, { tokens: number; at: number }>();

  constructor(
    private readonly capacity: number,
    private readonly perSecond: number,
    private readonly now: () => number = Date.now,
    /** Past this many keys the full buckets (idle players) are dropped, so memory follows the active players only. */
    private readonly maxKeys = 5_000,
  ) {}

  /** Takes one token; `null` when allowed, else how long to wait for the next one. */
  take(key: string): number | null {
    const at = this.now();
    const bucket = this.buckets.get(key) ?? { tokens: this.capacity, at };
    const tokens = Math.min(this.capacity, bucket.tokens + ((at - bucket.at) / 1_000) * this.perSecond);

    if (tokens < 1) {
      this.buckets.set(key, { tokens, at });

      return Math.ceil(((1 - tokens) / this.perSecond) * 1_000);
    }

    this.buckets.set(key, { tokens: tokens - 1, at });

    if (this.buckets.size > this.maxKeys) {
      this.prune(at);
    }

    return null;
  }

  private prune(at: number): void {
    for (const [key, bucket] of this.buckets) {
      if (bucket.tokens + ((at - bucket.at) / 1_000) * this.perSecond >= this.capacity) {
        this.buckets.delete(key);
      }
    }
  }
}
