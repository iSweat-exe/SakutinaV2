/** Un brouillon par administrateur et par serveur (éditeur, recherche…), en mémoire, oublié après 30 minutes sans y toucher. */
export class DraftStore<T> {
  private readonly drafts = new Map<string, { draft: T; touchedAt: number }>();

  constructor(
    private readonly clock: () => number = Date.now,
    private readonly ttlMs = 30 * 60_000,
  ) {}

  open(guildId: string, userId: string, draft: T): T {
    this.sweep();
    this.drafts.set(`${guildId}:${userId}`, { draft, touchedAt: this.clock() });

    return draft;
  }

  get(guildId: string, userId: string): T | null {
    this.sweep();
    const entry = this.drafts.get(`${guildId}:${userId}`);

    if (!entry) return null;

    entry.touchedAt = this.clock();

    return entry.draft;
  }

  close(guildId: string, userId: string): void {
    this.drafts.delete(`${guildId}:${userId}`);
  }

  private sweep(): void {
    const limit = this.clock() - this.ttlMs;

    for (const [key, entry] of this.drafts) {
      if (entry.touchedAt < limit) this.drafts.delete(key);
    }
  }
}
