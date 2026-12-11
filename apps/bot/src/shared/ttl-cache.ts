type Entry<Value> = Readonly<{ value: Value; expiresAt: number }>;

/**
 * Per-key cache with a time to live. Concurrent misses on the same key share one load: after a restart or an expiry,
 * a burst of messages on a busy server costs one database read instead of one per message. A failed load is not
 * cached, and an entry invalidated while its load is in flight is not stored (the load may predate the change).
 */
export class TtlCache<Value> {
  private readonly entries = new Map<string, Entry<Value>>();
  private readonly loading = new Map<string, Promise<Value>>();
  private readonly generations = new Map<string, number>();

  constructor(
    private readonly ttlMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  /** The fresh cached value, if any: lets async callers answer a hit without waiting on an extra promise. */
  peek(key: string): Value | undefined {
    const hit = this.entries.get(key);

    return hit && hit.expiresAt > this.now() ? hit.value : undefined;
  }

  get(key: string, load: () => Promise<Value>): Promise<Value> {
    const hit = this.peek(key);

    if (hit !== undefined) {
      return Promise.resolve(hit);
    }

    const pending = this.loading.get(key);

    if (pending) {
      return pending;
    }

    const generation = this.generations.get(key) ?? 0;
    const started = load().then(
      (value) => {
        this.finish(key, started);

        if ((this.generations.get(key) ?? 0) === generation) {
          this.entries.set(key, { value, expiresAt: this.now() + this.ttlMs });
        }

        return value;
      },
      (error: unknown) => {
        this.finish(key, started);

        throw error;
      },
    );

    this.loading.set(key, started);

    return started;
  }

  /** Forgets the key so the next read goes to the source, even if a load for it is running. */
  delete(key: string): void {
    this.entries.delete(key);
    this.loading.delete(key);
    this.generations.set(key, (this.generations.get(key) ?? 0) + 1);
  }

  /** Forgets every key (tests, and a wholesale reload). */
  clear(): void {
    for (const key of new Set([...this.entries.keys(), ...this.loading.keys()])) {
      this.delete(key);
    }
  }

  private finish(key: string, promise: Promise<Value>): void {
    if (this.loading.get(key) === promise) {
      this.loading.delete(key);
    }
  }
}
